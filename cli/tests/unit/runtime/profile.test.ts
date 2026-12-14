import { describe, expect, test } from 'bun:test'
import { loadProfiles, parseProfiles, RUNTIME_OPS } from '../../../src/runtime/profile'

describe('runtimes.json profile', () => {
  const profiles = loadProfiles()

  test('lists every host and terminal the swarm playbooks support', () => {
    expect(profiles.map((profile) => profile.name)).toEqual(['t3', 'claude-code', 'codex', 'pi', 'rex', 'herdr'])
    expect(profiles.filter((profile) => profile.axis === 'terminal').map((profile) => profile.name)).toEqual(['rex', 'herdr'])
  })

  test('every profile states every op, with unsupported spelled out', () => {
    for (const profile of profiles) {
      expect(Object.keys(profile.ops).sort()).toEqual([...RUNTIME_OPS].sort())
      for (const op of RUNTIME_OPS) expect(profile.ops[op].trim().length).toBeGreaterThan(0)
      expect(profile.detect.length).toBeGreaterThan(0)
    }
  })

  test('the T3 profile carries the host rules that differ from Claude Code', () => {
    const t3 = profiles.find((profile) => profile.name === 't3')
    expect(t3?.kind).toBe('profile')
    expect(t3?.ops.read_only).toStartWith('unsupported')
    expect(t3?.ops.background).toContain('delegate_task')
    expect(t3?.ops.pr_wait).toContain('watch_pull_request')
    const claude = profiles.find((profile) => profile.name === 'claude-code')
    expect(claude?.ops.background).toContain('run_in_background')
    expect(claude?.ops.pr_wait).toContain('gh pr checks --watch')
  })

  test('a malformed profile is refused with the field that failed', () => {
    const good = { name: 'x', axis: 'host', kind: 'profile', detect: [{ env: 'X' }], ops: Object.fromEntries(RUNTIME_OPS.map((op) => [op, 'do it'])) }
    expect(() => parseProfiles(JSON.stringify({ version: 1, runtimes: [good] }))).not.toThrow()
    const missingOp = { ...good, ops: { ...good.ops, pr_wait: undefined } }
    expect(() => parseProfiles(JSON.stringify({ version: 1, runtimes: [missingOp] }))).toThrow('x: ops.pr_wait')
    expect(() => parseProfiles(JSON.stringify({ version: 1, runtimes: [{ ...good, kind: 'magic' }] }))).toThrow('x: kind')
    expect(() => parseProfiles(JSON.stringify({ version: 1, runtimes: [{ ...good, detect: [] }] }))).toThrow('x: detect')
    expect(() => parseProfiles(JSON.stringify({ version: 1, runtimes: [good, good] }))).toThrow('duplicate runtime x')
  })
})
