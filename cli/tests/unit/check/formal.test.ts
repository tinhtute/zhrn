import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { CLI_ROOT, replayEnv } from './replay'

// `zstack-cli check formal`: five outcomes, each with its own exit code; `--expect` exits 0
// only on that outcome. The fake checker exits 1 for both a violation and a parse
// error, so only the caller's declared signal (--violation-match) tells them apart.

const FORMAL = join(CLI_ROOT, 'src', 'check', 'formal.ts')
const CHECKER = join(CLI_ROOT, 'tests', 'fixtures', 'formal', 'checker.sh')
const MATCH = ['--violation-match', 'invariant \\w+ is violated']

function zstackCli(argv: string[]) {
  const code = `import { runFormal } from ${JSON.stringify(FORMAL)}; process.exitCode = await runFormal(${JSON.stringify(argv)})`
  const r = spawnSync(process.execPath, ['-e', code], {
    env: replayEnv(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}
const check = (mode: string, ...flags: string[]) => zstackCli([...flags, '--', 'sh', CHECKER, mode])

describe('zstack-cli check formal: outcomes', () => {
  test('pass exits 0', () => {
    const r = check('pass', ...MATCH)
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('formal: pass')
  })

  test('violation (declared by --violation-match) exits 10', () => {
    const r = check('violation', ...MATCH)
    expect(r.rc).toBe(10)
    expect(r.stdout).toContain('formal: violation')
  })

  test('violation declared by --violation-exit exits 10', () => {
    expect(check('violation12', '--violation-exit', '12').rc).toBe(10)
  })

  test('--violation-exit and --violation-match together need both', () => {
    expect(check('violation', '--violation-exit', '12', ...MATCH).rc).toBe(40)
    expect(check('violation12', '--violation-exit', '12', ...MATCH).rc).toBe(10)
  })

  test('the match reads stderr too', () => {
    expect(check('violation', '--violation-match', '^counterexample:').rc).toBe(10)
  })

  test('a timeout is inconclusive, exits 20, and kills the checker', () => {
    const start = Date.now()
    const r = check('slow', '-t', '1', ...MATCH)
    expect(Date.now() - start).toBeLessThan(10_000)
    expect(r.rc).toBe(20)
    expect(r.stdout).toContain('formal: inconclusive')
    expect(r.stdout).not.toContain('done')
  })

  test('a timeout ends a checker that ignores SIGTERM: SIGKILL to the group after the grace', () => {
    const start = Date.now()
    const r = zstackCli(['-t', '1', '--', 'sh', '-c', 'trap "" TERM; sleep 9; echo la""te'])
    expect(Date.now() - start).toBeLessThan(7_000)
    expect(r.rc).toBe(20)
    expect(r.stdout).toContain('formal: inconclusive (timeout after 1 s)')
    expect(r.stdout).not.toContain('late')
  }, 20_000)

  test('a tool not on PATH is tool missing, exit 30', () => {
    const r = zstackCli([...MATCH, '--', 'zstack-cli-no-such-checker-xyz', 'spec.tla'])
    expect(r.rc).toBe(30)
    expect(r.stdout).toContain('formal: tool missing')
  })

  test('a checker that exits 127 (its tool not found) is tool missing', () => {
    expect(check('missing', ...MATCH).rc).toBe(30)
  })

  test('a parse error with the violation exit code but no violation text is spec error, exit 40', () => {
    const r = check('parse', ...MATCH)
    expect(r.rc).toBe(40)
    expect(r.stdout).toContain('formal: spec error')
    expect(r.stdout).toContain('unexpected token')
  })

  test('a non-zero exit with no declared violation signal is spec error, never violation', () => {
    expect(check('violation').rc).toBe(40)
  })

  test('the command after -- runs as one argv, not through a shell', () => {
    const r = zstackCli(['--', 'echo', '$HOME;', 'exit', '3'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('$HOME; exit 3')
  })
})

describe('zstack-cli check formal: --expect', () => {
  test('--expect pass exits 0 on pass', () => {
    expect(check('pass', '--expect', 'pass').rc).toBe(0)
  })

  test('--expect pass fails on a violation', () => {
    const r = check('violation', '--expect', 'pass', ...MATCH)
    expect(r.rc).toBe(1)
    expect(r.stdout).toContain('expected pass')
  })

  test('--expect violation exits 0 on a violation', () => {
    expect(check('violation', '--expect', 'violation', ...MATCH).rc).toBe(0)
  })

  test('--expect violation fails on a pass', () => {
    expect(check('pass', '--expect', 'violation', ...MATCH).rc).toBe(1)
  })

  test('--expect violation fails on a missing tool', () => {
    expect(zstackCli(['--expect', 'violation', ...MATCH, '--', 'zstack-cli-no-such-checker-xyz']).rc).toBe(1)
    expect(check('missing', '--expect', 'violation', '--violation-exit', '127').rc).toBe(2)
  })

  test('--expect violation fails on a timeout', () => {
    const r = check('slow', '--expect', 'violation', '-t', '1', ...MATCH)
    expect(r.rc).toBe(1)
    expect(r.stdout).toContain('formal: inconclusive')
  })

  test('--expect violation fails on a parse error that shares the violation exit code', () => {
    const r = check('parse', '--expect', 'violation', '--violation-exit', '1', ...MATCH)
    expect(r.rc).toBe(1)
    expect(r.stdout).toContain('formal: spec error')
  })

  test('--expect violation without a declared violation signal is a usage error', () => {
    const r = check('violation', '--expect', 'violation')
    expect(r.rc).toBe(2)
    expect(r.stderr).toContain('usage: zstack-cli check formal')
  })
})

describe('zstack-cli check formal: usage', () => {
  test('-h prints the help and exits 0', () => {
    const r = zstackCli(['-h'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('zstack-cli check formal')
  })

  for (const argv of [
    [],
    ['sh', CHECKER, 'pass'],
    ['--'],
    ['--expect', 'maybe', '--', 'true'],
    ['--expect'],
    ['-t', '5s', '--', 'true'],
    ['--violation-exit', '0', '--', 'true'],
    ['--violation-exit', 'x', '--', 'true'],
    ['--violation-match', '(', '--', 'true'],
    ['--bogus', '--', 'true'],
    ['--expect', 'violation', '--violation-exit', '1', '--expect', 'pass', '--', 'true'],
  ]) {
    test(`usage error: ${JSON.stringify(argv)}`, () => {
      expect(zstackCli(argv).rc).toBe(2)
    })
  }
})
