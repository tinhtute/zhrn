import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { detect } from '../../../src/runtime/detect'

const CLI = resolve(import.meta.dir, '../../../src/cli.ts')

describe('runtime detect', () => {
  test('T3 wins over the Claude Code it runs', () => {
    expect(detect({ CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 't3-code' }).host?.name).toBe('t3')
    expect(detect({ CLAUDECODE: '1', T3CODE_THREAD_ID: 'thread-1' }).host?.name).toBe('t3')
  })

  test('each host is found by its own marker', () => {
    expect(detect({ CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli' }).host?.name).toBe('claude-code')
    expect(detect({ CODEX_SESSION_ID: 'abc' }).host?.name).toBe('codex')
    expect(detect({ PI_SESSION_ID: 'abc' }).host?.name).toBe('pi')
  })

  test('host and terminal are separate axes', () => {
    const nested = detect({ CLAUDECODE: '1', T3CODE_THREAD_ID: 't', REX_BLOCK: 'block:1' })
    expect(nested.host?.name).toBe('t3')
    expect(nested.terminal?.name).toBe('rex')
    expect(detect({ HERDR_PANE_ID: 'w1:p1' }).terminal?.name).toBe('herdr')
    expect(detect({ HERDR_PANE_ID: 'w1:p1' }).host).toBeUndefined()
  })

  test('a worker inherits the controller markers, so the inner host wins and every match is listed', () => {
    const piUnderClaude = detect({ CLAUDECODE: '1', PI_SESSION_ID: 's1' })
    expect(piUnderClaude.host?.name).toBe('pi')
    expect(piUnderClaude.hosts).toEqual(['pi', 'claude-code'])
    expect(detect({ CLAUDECODE: '1', T3CODE_THREAD_ID: 't', CODEX_SESSION_ID: 'c' }).host?.name).toBe('codex')
  })

  test('ZHRN_HOST and ZHRN_TERMINAL override the markers; an unknown name is refused', () => {
    expect(detect({ CLAUDECODE: '1', PI_SESSION_ID: 's1', ZHRN_HOST: 'claude-code' }).host?.name).toBe('claude-code')
    expect(detect({ REX_BLOCK: 'b', ZHRN_TERMINAL: 'herdr' }).terminal?.name).toBe('herdr')
    expect(() => detect({ ZHRN_HOST: 'rex' })).toThrow('ZHRN_HOST')
    expect(() => detect({ ZHRN_TERMINAL: 'nope' })).toThrow('ZHRN_TERMINAL')
  })

  test('an empty value is not a marker, and nothing matched is reported as such', () => {
    const none = detect({ CLAUDECODE: '', T3CODE_THREAD_ID: '' })
    expect(none.host).toBeUndefined()
    expect(none.terminal).toBeUndefined()
  })

  test('zstack-cli runtime detect --json prints the matched profiles and their ops', () => {
    const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', CLAUDECODE: '1', T3CODE_THREAD_ID: 't', REX_BLOCK: 'block:1' }
    const run = spawnSync('bun', [CLI, 'runtime', 'detect', '--json'], { env, encoding: 'utf8' })
    expect(run.status).toBe(0)
    const out = JSON.parse(run.stdout) as { host: { name: string; ops: Record<string, string> }; terminal: { name: string } }
    expect(out.host.name).toBe('t3')
    expect(out.host.ops.pr_wait).toContain('watch_pull_request')
    expect(out.terminal.name).toBe('rex')
  })

  test('nothing matched prints null in JSON, and a bad override exits 2', () => {
    const base = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    const none = spawnSync('bun', [CLI, 'runtime', 'detect', '--json'], { env: base, encoding: 'utf8' })
    expect(JSON.parse(none.stdout)).toEqual({ host: null, terminal: null, matched: { hosts: [], terminals: [] } })
    const bad = spawnSync('bun', [CLI, 'runtime', 'detect'], { env: { ...base, ZHRN_HOST: 'bogus' }, encoding: 'utf8' })
    expect(bad.status).toBe(2)
    expect(bad.stderr).toContain('ZHRN_HOST')
  })

  test('zstack-cli runtime detect prints readable lines, and nothing matched is not an error', () => {
    const run = spawnSync('bun', [CLI, 'runtime', 'detect'], { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }, encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('host: unknown')
    expect(run.stdout).toContain('terminal: none')
  })

  test('a usage error exits 2', () => {
    expect(spawnSync('bun', [CLI, 'runtime', 'detect', '--bogus'], { encoding: 'utf8' }).status).toBe(2)
    expect(spawnSync('bun', [CLI, 'runtime'], { encoding: 'utf8' }).status).toBe(2)
  })
})
