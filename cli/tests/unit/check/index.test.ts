import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

// `zhrn check` routes each subcommand through cli.ts; the plan path loads none of it (R9).
const CLI = join(import.meta.dir, '..', '..', '..', 'src', 'cli.ts')
const run = (...argv: string[]) => spawnSync('bun', [CLI, 'check', ...argv], { encoding: 'utf8' })

describe('zhrn check routing', () => {
  for (const sub of ['risk', 'panel', 'proof', 'formal', 'worktree']) {
    test(`${sub} -h is routed and exits 0`, () => {
      // -h, not --help: proof keeps the retired record-check script's getopts, where --help is a usage error
      const r = run(sub, '-h')
      expect(r.status).toBe(0)
      expect(r.stdout + r.stderr).toContain(`zhrn check ${sub}`)
    })
    test(`the top-level help lists ${sub}`, () => {
      expect(run('--help').stdout).toMatch(new RegExp(`^  ${sub} `, 'm'))
    })
  }

  test('an unknown subcommand exits 2', () => {
    expect(run('nope').status).toBe(2)
  })

  test('proof runs a command end to end', () => {
    const r = run('proof', '--', 'true')
    expect(r.status).toBe(0)
  })
})
