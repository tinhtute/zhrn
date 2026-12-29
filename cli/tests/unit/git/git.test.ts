import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { groupLines, hasSource, kindOf } from '../../../src/git/group'
import { CLI, replayEnv } from '../check/replay'
import { git, goldens, replay, withSandbox, zstackCli } from './golden'

// Golden parity for `zstack-cli git scan` and `zstack-cli git group` against the scan/group
// goldens in cli/tests/fixtures/git, byte for byte (stdout, stderr, rc).
// Named differences, and the only ones:
//   1. scan: a hit or risky file whose path holds a space (or a glob character) prints
//      as one line, where the shell word-split (and globbed) it;
//   2. group: a top-level path starting with "-" is grouped, where the shell's
//      `basename` took it for an option and the script exited 1;
//   3. group: lines sort in C byte order whatever the locale (the script's `sort`
//      followed LC_ALL; the contract env sets C, so the goldens are unchanged);
//   4. scan: a non-ASCII risky name is caught and printed as its bytes (the shell
//      matched git's quoted form and missed it);
//   5. scan: a secret grep that cannot run exits 3 (the shell printed ok).
// Paths are bytes on both sides: a name that is not valid UTF-8 is scanned and printed
// unchanged, and output larger than a pipe buffer arrives whole; a reader that closes
// early ends zstack-cli with 141 and no error text.
// The extra cases' expected strings were checked against the shell originals once.

const cases = goldens('git')
const SUB: Record<string, string[]> = { scan: ['git', 'scan'], group: ['git', 'group'] }

function subOf(name: string): string[] {
  return name.startsWith('scan-') ? (SUB.scan as string[]) : (SUB.group as string[])
}

/** A key-shaped value built at run time, never written literally. */
const KEY = `AKIA${'A'.repeat(16)}`

function run(repo: string, ...args: string[]) {
  return zstackCli(args, repo, replayEnv())
}

describe('zstack-cli git: golden parity', () => {
  test('the six git goldens are present', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'group-staged-hit', 'group-staged-miss', 'group-staged-usage',
      'scan-staged-hit', 'scan-staged-miss', 'scan-staged-usage',
    ])
  })

  for (const c of cases) {
    test(c.name, () => {
      const got = replay('git', c, subOf(c.name))
      expect(got.stdout).toBe(c.stdout)
      expect(got.stderr).toBe(c.stderr)
      expect(got.rc).toBe(c.rc)
    }, 20000)
  }
})

describe('zstack-cli git scan', () => {
  test('a staged .env.example is not a risky file, a staged .env is', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, '.env.example'), 'X=1\n')
      git(repo, 'add', '.env.example')
      expect(run(repo, 'git', 'scan')).toEqual({ stdout: 'ok\n', stderr: '', rc: 0 })
      mkdirSync(join(repo, 'app'))
      writeFileSync(join(repo, 'app', '.env'), 'X=1\n')
      git(repo, 'add', 'app/.env')
      expect(run(repo, 'git', 'scan')).toEqual({ stdout: 'file: app/.env\n', stderr: '', rc: 1 })
    })
  })

  test('a deleted file is not scanned, and an all-deletion stage does not grep the whole index', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, 'keep.txt'), `key = ${KEY}\n`)
      writeFileSync(join(repo, 'gone.txt'), `key = ${KEY}\n`)
      writeFileSync(join(repo, 'id.pem'), 'x\n')
      git(repo, 'add', '-A')
      git(repo, 'commit', '-qm', 'base')
      git(repo, 'rm', '-q', 'gone.txt', 'id.pem')
      const got = run(repo, 'git', 'scan')
      expect(got).toEqual({ stdout: 'ok\n', stderr: '', rc: 0 })
      expect(got.stdout).not.toContain(KEY)
    })
  })

  test('hits come before files, keep file:line only, and never print the value', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      // The credential URL is joined at run time so the commit guard never sees it literally.
      const url = ['https://u', 'p@host/x'].join(':')
      writeFileSync(join(repo, 'a.txt'), `one\nurl = ${url}\npassword: x\n`)
      writeFileSync(join(repo, 'b.key'), `token=${KEY}\n`)
      git(repo, 'add', '-A')
      const got = run(repo, 'git', 'scan')
      expect(got.stdout).toBe('secret: a.txt:2\nsecret: a.txt:3\nsecret: b.key:1\nfile: b.key\n')
      expect(got.stdout).not.toContain(KEY)
      expect(got.rc).toBe(1)
    })
  })

  test('the ERE is git\'s: [[:space:]] matches a tab before the separator', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, 'c.txt'), 'api_key\t= x\n')
      git(repo, 'add', '-A')
      expect(run(repo, 'git', 'scan')).toEqual({ stdout: 'secret: c.txt:1\n', stderr: '', rc: 1 })
    })
  })

  test('named difference: a path with a space prints as one line (the shell split it in two)', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, 'my cfg.txt'), `key = ${KEY}\n`)
      writeFileSync(join(repo, 'my id.pem'), 'x\n')
      git(repo, 'add', '-A')
      // The shell printed: secret: my / secret: cfg.txt:1 / file: my / file: id.pem
      expect(run(repo, 'git', 'scan')).toEqual({ stdout: 'secret: my cfg.txt:1\nfile: my id.pem\n', stderr: '', rc: 1 })
    })
  })
})

/** Stage a blob under a path given as raw bytes (plumbing, so any byte sequence works). */
function stageBytes(repo: string, path: Buffer, content: string): void {
  const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: repo, env: replayEnv(), input: content, encoding: 'utf8' }).stdout.trim()
  const line = Buffer.concat([Buffer.from(`100644 ${blob}\t`), path, Buffer.from('\0')])
  expect(spawnSync('git', ['update-index', '--add', '-z', '--index-info'], { cwd: repo, env: replayEnv(), input: line }).status).toBe(0)
}

/** zstack-cli's stdout as raw bytes, with git's core.quotepath set to `quote`. */
function rawRun(repo: string, quote: boolean, ...args: string[]): { stdout: Buffer; rc: number | null } {
  const env = { ...replayEnv(), GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.quotepath', GIT_CONFIG_VALUE_0: String(quote) }
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: repo, env })
  return { stdout: r.stdout, rc: r.status }
}

/** git init plus 4000 staged code paths, over 200 KB of `zstack-cli git group` output; returns the names. */
function stageMany(repo: string): string[] {
  git(repo, 'init', '-q')
  const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: repo, env: replayEnv(), input: 'x\n', encoding: 'utf8' }).stdout.trim()
  const names = Array.from({ length: 4000 }, (_, i) => `src/${String(i).padStart(5, '0')}-${'n'.repeat(40)}.ts`)
  const info = names.map((n) => `100644 ${blob}\t${n}\n`).join('')
  expect(spawnSync('git', ['update-index', '--add', '--index-info'], { cwd: repo, env: replayEnv(), input: info }).status).toBe(0)
  return names
}

const BAD = Buffer.from([0x62, 0x61, 0x64, 0xff, 0x6e, 0x2e, 0x74, 0x78, 0x74]) // "bad\xffn.txt", not UTF-8

describe('zstack-cli git: paths are bytes', () => {
  test('scan finds a secret in a file whose name is not valid UTF-8, quoted or raw', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      stageBytes(repo, BAD, `key = ${KEY}\n`)
      expect(rawRun(repo, true, 'git', 'scan')).toEqual({ stdout: Buffer.from('secret: "bad\\377n.txt":1\n'), rc: 1 })
      const raw = rawRun(repo, false, 'git', 'scan')
      expect(raw.rc).toBe(1)
      expect(raw.stdout.equals(Buffer.concat([Buffer.from('secret: '), BAD, Buffer.from(':1\n')]))).toBe(true)
    })
  })

  test('group prints a name that is not valid UTF-8 as its own bytes', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      stageBytes(repo, BAD, 'x\n')
      const raw = rawRun(repo, false, 'git', 'group')
      expect(raw.rc).toBe(0)
      expect(raw.stdout.equals(Buffer.concat([Buffer.from('docs: '), BAD, Buffer.from('\n')]))).toBe(true)
    })
  })

  test('a renamed file is scanned (diff-filter R)', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, 'old.txt'), `key = ${KEY}\n`)
      git(repo, 'add', '-A')
      git(repo, 'commit', '-qm', 'base')
      git(repo, 'mv', 'old.txt', 'new.txt')
      expect(run(repo, 'git', 'scan')).toEqual({ stdout: 'secret: new.txt:1\n', stderr: '', rc: 1 })
    })
  })

  test('named difference: a non-ASCII risky name is caught and printed as its bytes (the shell missed the quoted form)', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      const name = Buffer.from('clé.pem')
      stageBytes(repo, name, 'x\n')
      const quoted = rawRun(repo, true, 'git', 'scan')
      expect(quoted.rc).toBe(1)
      expect(quoted.stdout.equals(Buffer.concat([Buffer.from('file: '), name, Buffer.from('\n')]))).toBe(true)
    })
  })

  test('named difference: a secret grep that cannot run fails closed with 3 (the shell printed ok)', () => {
    withSandbox((tmp, repo) => {
      git(repo, 'init', '-q')
      writeFileSync(join(repo, 'c.txt'), `key = ${KEY}\n`)
      git(repo, 'add', '-A')
      // A PATH with git but no xargs.
      const bin = join(tmp, 'bin')
      mkdirSync(bin)
      const gitPath = spawnSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim()
      symlinkSync(gitPath, join(bin, 'git'))
      const r = spawnSync(process.execPath, [CLI, 'git', 'scan'], { cwd: repo, env: { ...replayEnv(), PATH: bin }, encoding: 'utf8' })
      expect(r.status).toBe(3)
      expect(r.stdout).toBe('')
      expect(r.stderr).toContain('the secret grep did not run')
    })
  })

  test('output larger than a pipe buffer arrives whole through a pipe', () => {
    withSandbox((_tmp, repo) => {
      const names = stageMany(repo)
      const want = names.map((n) => `code: ${n}\n`).join('')
      expect(want.length).toBeGreaterThan(200_000)
      // A slow reader: the pipe fills while zstack-cli is about to exit.
      const r = spawnSync('bash', ['-c', `"${process.execPath}" "${CLI}" git group | (sleep 1; cat); echo "rc=\${PIPESTATUS[0]}"`], { cwd: repo, env: replayEnv(), encoding: 'utf8', maxBuffer: 1 << 26 })
      expect(r.stdout).toBe(`${want}rc=0\n`)
    })
  }, 30000)

  test('a reader that closes early ends zstack-cli quietly with 141, as SIGPIPE ended the shell', () => {
    withSandbox((_tmp, repo) => {
      stageMany(repo)
      const r = spawnSync('bash', ['-c', `"${process.execPath}" "${CLI}" git group | head -1 >/dev/null; echo "rc=\${PIPESTATUS[0]}"`], { cwd: repo, env: replayEnv(), encoding: 'utf8' })
      expect({ stdout: r.stdout, stderr: r.stderr }).toEqual({ stdout: 'rc=141\n', stderr: '' })
    })
  }, 30000)
})

describe('zstack-cli git group', () => {
  test('a co-located test is code, an orphan test is test', () => {
    withSandbox((_tmp, repo) => {
      git(repo, 'init', '-q')
      mkdirSync(join(repo, 'src'))
      for (const f of ['src/foo.go', 'src/foo_test.go', 'src/bar_test.go', 'src/app.ts', 'src/app.spec.ts', 'util.py', 'test_util.py', 'test_orphan.py']) {
        writeFileSync(join(repo, f), 'x\n')
      }
      git(repo, 'add', '-A')
      expect(run(repo, 'git', 'group')).toEqual({
        stdout:
          'code: src/app.spec.ts\ncode: src/app.ts\ncode: src/foo.go\ncode: src/foo_test.go\ncode: test_util.py\ncode: util.py\n' +
          'test: src/bar_test.go\ntest: test_orphan.py\n',
        stderr: '',
        rc: 0,
      })
    })
  })

  test('the case table: deps by basename, config, test dirs, docs, deletions listed', () => {
    const staged = [
      'web/package.json', 'requirements-dev.txt', 'go.sum', '.claude/settings.json', 'x/.claude/a.md',
      'tests/a.ts', 'pkg/__tests__/b.ts', 'NOTES.txt', 'docs/a.md', 'src/test_foo.py', 'test_dir/x.py', 'B', 'a',
    ]
    expect(groupLines(staged)).toEqual([
      'code: B', 'code: a', 'code: src/test_foo.py',
      'config: .claude/settings.json', 'config: x/.claude/a.md',
      'deps: go.sum', 'deps: requirements-dev.txt', 'deps: web/package.json',
      'docs: NOTES.txt', 'docs: docs/a.md',
      // `test_*.py` is a shell glob on the whole path: `*` crosses `/`, so test_dir/x.py is a test.
      'test: pkg/__tests__/b.ts', 'test: test_dir/x.py', 'test: tests/a.ts',
    ])
  })

  test('named difference: a path starting with "-" is grouped (the shell basename call failed, rc 1)', () => {
    expect(groupLines(['-n', 'docs/-x.md'])).toEqual(['code: -n', 'docs: docs/-x.md'])
  })

  test('source lookup: first _test. only, the test_ prefix, and a root-level source also counts', () => {
    expect(hasSource('a_test.b_test.go', new Set(['a.b_test.go']))).toBe(true)
    expect(hasSource('lib/test_x.py', new Set(['lib/x.py']))).toBe(true)
    expect(hasSource('deep/foo.test.ts', new Set(['foo.ts']))).toBe(true)
    expect(hasSource('deep/foo.test.ts', new Set(['other/foo.ts']))).toBe(false)
    expect(kindOf('x/test_y.py', new Set(['x/y.py']))).toBe('code')
  })
})

describe('zstack-cli git: dispatch', () => {
  test('--help prints usage, exit 0; no or unknown subcommand prints usage, exit 2', () => {
    withSandbox((tmp) => {
      const env = replayEnv()
      for (const flag of ['--help', '-h']) {
        const got = zstackCli(['git', flag], tmp, env)
        expect(got.rc).toBe(0)
        expect(got.stdout).toContain('zstack-cli git <subcommand> [flags]')
      }
      const none = zstackCli(['git'], tmp, env)
      expect(none.rc).toBe(2)
      expect(none.stderr).toContain('zstack-cli git <subcommand> [flags]')
      const bad = zstackCli(['git', 'nope'], tmp, env)
      expect(bad.rc).toBe(2)
      expect(bad.stderr).toStartWith('error: Unknown subcommand "nope" for "zstack-cli git"\nusage: zstack-cli git <subcommand>')
    })
  })
})
