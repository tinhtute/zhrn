import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatRow, oneLine, rollup, stateRow } from '../../../src/pr/state'
import { replayEnv } from '../check/replay'
import { goldens, replay, withSandbox, zstackCli } from '../git/golden'

// Golden parity for `zstack-cli pr state` against the pr goldens in cli/tests/fixtures/pr,
// replayed with the fake gh first on PATH. Named differences, and the only ones:
//   1. a usage error is effect/cli's (case pr-state-usage);
//   2. gh output at rc 0 that is not a JSON object gives an ERROR row with zstack-cli's
//      message, where the original printed jq's error (holding a temp-file path);
//   3. a gh that cannot start gives `gh: command not found`;
//   4. numbers print as JavaScript formats them (jq 1.7 kept the literal text);
//      integer PR numbers print the same up to 2^53;
//   5. a gh killed by a signal reports `gh exited <128+signo>` as bash did, without
//      bash's job notice on stderr.
// The extra cases' expected rows were checked against the shell + jq original once.

const cases = goldens('pr')

type Check = Record<string, string>
const run = (workflowName: string, name: string, startedAt: string, conclusion: string): Check => ({
  __typename: 'CheckRun', workflowName, name, startedAt, conclusion,
})
const ctx = (context: string, startedAt: string, state: string): Check => ({ __typename: 'StatusContext', context, startedAt, state })

/** A sandbox with a fake gh on PATH that prints `body` to stdout and `err` to stderr, then exits `rc`. */
function withFakeGh<T>(body: string, err: string, rc: number, fn: (cwd: string, env: Record<string, string>) => T): T {
  return withSandbox((tmp, repo) => {
    const bin = join(tmp, 'bin')
    mkdirSync(bin)
    writeFileSync(join(bin, 'body'), body)
    writeFileSync(join(bin, 'err'), err)
    writeFileSync(join(bin, 'gh'), `#!/bin/sh\ncat "${bin}/body"\ncat "${bin}/err" >&2\nexit ${rc}\n`)
    chmodSync(join(bin, 'gh'), 0o755)
    const env = replayEnv()
    env.PATH = `${bin}:${env.PATH ?? ''}`
    return fn(repo, env)
  })
}

describe('zstack-cli pr state: golden parity', () => {
  test('the three pr goldens are present', () => {
    expect(cases.map((c) => c.name)).toEqual(['pr-state-error', 'pr-state-hit', 'pr-state-usage'])
  })

  for (const c of cases) {
    test(c.name, () => {
      const got = replay('pr', c, ['pr', 'state'])
      expect(got.stdout).toBe(c.stdout)
      expect(got.rc).toBe(c.rc)
      expect(got.stderr).toBe(c.name === 'pr-state-usage' ? 'error: Missing required argument: PR\nusage: zstack-cli pr state [flags] <PR...>\nsee `zstack-cli pr state --help`\n' : c.stderr)
    }, 20000)
  }
})

describe('zstack-cli pr state: rollup', () => {
  test('a rerun counts once: the later startedAt wins, wherever it sits in the list', () => {
    expect(rollup([run('ci', 'e2e', '2026-01-01T00:00:02Z', 'SUCCESS'), run('ci', 'e2e', '2026-01-01T00:00:01Z', 'FAILURE')])).toEqual({ pass: 1, fail: 0, pending: 0 })
    expect(rollup([run('ci', 'e2e', '2026-01-01T00:00:01Z', 'SUCCESS'), run('ci', 'e2e', '2026-01-01T00:00:02Z', 'FAILURE')])).toEqual({ pass: 0, fail: 1, pending: 0 })
  })

  test('a startedAt tie goes to the later entry, as jq max_by', () => {
    expect(rollup([run('ci', 'x', 't', 'FAILURE'), run('ci', 'x', 't', 'SUCCESS')])).toEqual({ pass: 1, fail: 0, pending: 0 })
    expect(rollup([run('ci', 'x', 't', 'SUCCESS'), { __typename: 'CheckRun', workflowName: 'ci', name: 'x', conclusion: 'FAILURE' }])).toEqual({ pass: 1, fail: 0, pending: 0 })
  })

  test('same-named jobs in different workflows count apart', () => {
    expect(rollup([run('web', 'build', 't1', 'SUCCESS'), run('api', 'build', 't2', 'FAILURE')])).toEqual({ pass: 1, fail: 1, pending: 0 })
  })

  test('StatusContext states: SUCCESS pass, FAILURE/ERROR fail, else pending; keyed by context', () => {
    const checks = [
      ctx('a', 't1', 'SUCCESS'), ctx('b', 't1', 'FAILURE'), ctx('c', 't1', 'ERROR'),
      ctx('d', 't1', 'PENDING'), ctx('e', 't1', 'EXPECTED'), ctx('a', 't0', 'FAILURE'),
    ]
    expect(rollup(checks)).toEqual({ pass: 1, fail: 2, pending: 2 })
  })

  test('CheckRun conclusions: the pass and fail sets, anything else pending', () => {
    const cs = ['SUCCESS', 'NEUTRAL', 'SKIPPED', 'FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', '', 'STALE']
    expect(rollup(cs.map((c, i) => run('w', `n${i}`, 't', c)))).toEqual({ pass: 3, fail: 5, pending: 2 })
  })

  test('rows print as @tsv: null as empty, no rollup as 0/0/0, escapes in strings', () => {
    expect(stateRow('{"number":7,"state":"OPEN","headRefOid":"a\\tb","updatedAt":null}')).toBe('7\tOPEN\ta\\tb\t0\t0\t0\t')
    expect(stateRow('null')).toBe('\t\t\t0\t0\t0\t')
  })

  test('stderr collapses to one line: tabs, newlines and space runs to one space, ends trimmed', () => {
    expect(oneLine('  a\tb\n\nc  \n')).toBe('a b c')
    expect(oneLine('x\ry\n')).toBe('x\ry')
  })

  test('empty gh output at rc 0 and silent failures fall back to "gh exited <rc>"', () => {
    expect(formatRow('5', { rc: 0, stdout: '\n', stderr: 'warn' })).toEqual({ line: '5\tERROR\tgh exited 0', error: true })
    expect(formatRow('5', { rc: 4, stdout: '', stderr: '' })).toEqual({ line: '5\tERROR\tgh exited 4', error: true })
  })
})

describe('zstack-cli pr state: gh edge cases', () => {
  test('named difference: a JSON error from gh at exit 0 is an ERROR row with zstack-cli\'s message, rc 1', () => {
    withFakeGh('{"number": 9, oops', 'ignored\n', 0, (cwd, env) => {
      const got = zstackCli(['pr', 'state', '9'], cwd, env)
      expect(got.rc).toBe(1)
      expect(got.stdout).toMatch(/^9\tERROR\tinvalid JSON from gh: [^\t\n]+\n$/)
      expect(got.stderr).toBe('')
    })
  })

  test('a non-object payload at exit 0 is an ERROR row, rc 1', () => {
    withFakeGh('"text"', '', 0, (cwd, env) => {
      const got = zstackCli(['pr', 'state', '9'], cwd, env)
      expect(got.rc).toBe(1)
      expect(got.stdout).toBe('9\tERROR\tcannot index string with "statusCheckRollup"\n')
    })
  })

  test('gh failing prints its stderr on one line; every argument gets a row in order', () => {
    withFakeGh('', 'HTTP 401:\tbad   credentials\n(https://api.github.com)\n', 1, (cwd, env) => {
      const got = zstackCli(['pr', 'state', '4', 'x'], cwd, env)
      expect(got.rc).toBe(1)
      expect(got.stdout).toBe('4\tERROR\tHTTP 401: bad credentials (https://api.github.com)\nx\tERROR\tHTTP 401: bad credentials (https://api.github.com)\n')
    })
  })

  test('named difference: no gh on PATH gives an ERROR row "gh: command not found", rc 1', () => {
    withSandbox((tmp, repo) => {
      const env = { ...replayEnv(), PATH: join(tmp, 'empty') }
      // zstack-cli starts from the absolute bun path, so an empty PATH only hides gh.
      const got = zstackCli(['pr', 'state', '1'], repo, env)
      expect(got.rc).toBe(1)
      expect(got.stdout).toBe('1\tERROR\tgh: command not found\n')
    })
  })
})

describe('zstack-cli pr state: gh killed by a signal', () => {
  test('named difference 5: a gh killed by TERM gives "gh exited 143", rc 1', () => {
    withSandbox((tmp, repo) => {
      const bin = join(tmp, 'bin')
      mkdirSync(bin)
      writeFileSync(join(bin, 'gh'), '#!/bin/sh\nkill -TERM $$\n')
      chmodSync(join(bin, 'gh'), 0o755)
      const env = replayEnv()
      env.PATH = `${bin}:${env.PATH ?? ''}`
      expect(zstackCli(['pr', 'state', '7'], repo, env)).toEqual({ stdout: '7\tERROR\tgh exited 143\n', stderr: '', rc: 1 })
    })
  })
})

describe('zstack-cli pr: dispatch', () => {
  test('--help prints usage, exit 0; no or unknown subcommand prints usage, exit 2', () => {
    withSandbox((tmp) => {
      const env = replayEnv()
      for (const flag of ['--help', '-h']) {
        const got = zstackCli(['pr', flag], tmp, env)
        expect(got.rc).toBe(0)
        expect(got.stdout).toContain('zstack-cli pr <subcommand> [flags]')
      }
      const none = zstackCli(['pr'], tmp, env)
      expect(none.rc).toBe(2)
      expect(none.stderr).toContain('zstack-cli pr <subcommand> [flags]')
      const bad = zstackCli(['pr', 'nope'], tmp, env)
      expect(bad.rc).toBe(2)
      expect(bad.stderr).toStartWith('error: Unknown subcommand "nope" for "zstack-cli pr"\nusage: zstack-cli pr <subcommand>')
    })
  })
})
