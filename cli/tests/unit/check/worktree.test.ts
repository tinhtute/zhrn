import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLI, replayEnv } from './replay'

// `zstack-cli check worktree` against the retired readonly-worktree script and the
// read-only worktree fixture test-agent-models.sh once held. No goldens: parity is
// the script's exit codes, stdout, on-disk layout and permissions, captured from it
// before its deletion and pinned as literals below.
// Named differences, and the only ones allowed:
//   1. usage errors are effect/cli's, and refusal lines name `zstack-cli check worktree`
//      where the script said its own name;
//   2. -h/--help prints help (rc 0);
//   3. the mkdtemp failure line is zstack-cli's own wording (same rc 1).
// Every fixture is a throwaway repo under a temp dir; GIT_* is stripped from every env.

const ROOT = process.getuid?.() === 0

type Run = { stdout: string; stderr: string; rc: number | null }

function zstackCli(argv: string[], cwd: string, tmp: string): Run {
  const r = spawnSync(process.execPath, [CLI, 'check', 'worktree', ...argv], { cwd, env: replayEnv({ TMPDIR: tmp }), encoding: 'utf8' })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}

const fixtures: string[] = []
afterEach(() => {
  for (const fx of fixtures.splice(0)) {
    spawnSync('chmod', ['-R', 'u+w', fx])
    rmSync(fx, { recursive: true, force: true })
  }
})

/** A temp dir holding a one-commit repo at fx/r. */
function fixture(): { fx: string; repo: string } {
  const fx = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-ro-')))
  fixtures.push(fx)
  const repo = join(fx, 'r')
  const env = replayEnv()
  const g = (...args: string[]) => {
    const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { env })
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  }
  spawnSync('git', ['init', '-q', repo], { env })
  writeFileSync(join(repo, 'f'), 'a\n')
  g('add', 'f')
  g('commit', '-q', '-m', 'f')
  return { fx, repo }
}

const git = (cwd: string, ...args: string[]) =>
  spawnSync('git', args, { cwd, env: replayEnv(), encoding: 'utf8' }).stdout.trim()
const writable = (p: string) => (statSync(p).mode & 0o222) !== 0
const canWrite = (p: string, body = 'x') => {
  try {
    writeFileSync(p, body)
    return true
  } catch {
    return false
  }
}
const verifyDirs = (fx: string) => readdirSync(fx).filter((n) => n.startsWith('verify-ro.'))
const worktrees = (repo: string) => git(repo, 'worktree', 'list', '--porcelain')

describe('zstack-cli check worktree <sha>', () => {
  test('creates a detached read-only worktree under TMPDIR with the verify-ro.* layout', () => {
    const { fx, repo } = fixture()
    const r = zstackCli(['HEAD'], repo, fx)
    expect(r.rc).toBe(0)
    expect(r.stdout).toMatch(new RegExp(`^${fx}/verify-ro\\.[A-Za-z0-9]{6}/tree\\n$`))
    const tree = r.stdout.trim()
    const dir = join(tree, '..')
    expect(readdirSync(dir).sort()).toEqual(['target', 'tmp', 'tree'])
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(git(tree, 'rev-parse', 'HEAD')).toBe(git(repo, 'rev-parse', 'HEAD'))
    expect(git(tree, 'symbolic-ref', '-q', 'HEAD')).toBe('')
    // permissions hold for any uid; a refused write only for non-root (root bypasses chmod).
    for (const p of [tree, join(tree, 'f')]) expect(writable(p)).toBe(false)
    expect(writable(join(dir, 'target'))).toBe(true)
    expect(writable(join(dir, 'tmp'))).toBe(true)
  })

  test.skipIf(ROOT)('a write inside the tree fails, and a gate still runs with its scratch beside it', () => {
    const { fx, repo } = fixture()
    const tree = zstackCli(['HEAD'], repo, fx).stdout.trim()
    expect(canWrite(join(tree, 'f'))).toBe(false)
    expect(canWrite(join(tree, 'new'), '')).toBe(false)
    expect(canWrite(join(tree, '..', 'target', 'build'))).toBe(true)
    expect(canWrite(join(tree, '..', 'tmp', 't'))).toBe(true)
    expect(spawnSync('git', ['status', '--porcelain'], { cwd: tree, env: replayEnv() }).status).toBe(0)
  })

  test('an unknown commit exits 1 and creates nothing', () => {
    const { fx, repo } = fixture()
    const r = zstackCli(['nope'], repo, fx)
    expect(r.rc).toBe(1)
    expect(r.stdout).toBe('')
    expect(r.stderr).toBe('unknown commit: nope\n')
    expect(verifyDirs(fx)).toEqual([])
  })

  test('a wrong argument count exits 2', () => {
    const { fx, repo } = fixture()
    expect(zstackCli([], repo, fx)).toMatchObject({ stdout: '', rc: 2 })
    expect(zstackCli(['HEAD', 'HEAD'], repo, fx).rc).toBe(2)
    expect(zstackCli(['--remove'], repo, fx)).toMatchObject({ stdout: '', rc: 2 })
    expect(zstackCli(['--remove', 'a', 'b'], repo, fx).rc).toBe(2)
  })
})

describe('zstack-cli check worktree --remove <path>', () => {
  test('removes the worktree and its verify-ro.* directory', () => {
    const { fx, repo } = fixture()
    const tree = zstackCli(['HEAD'], repo, fx).stdout.trim()
    expect(worktrees(repo)).toContain(`worktree ${tree}`)
    const r = zstackCli(['--remove', tree], repo, fx)
    expect(r).toEqual({ stdout: '', stderr: '', rc: 0 })
    expect(verifyDirs(fx)).toEqual([])
    expect(worktrees(repo)).not.toContain(`worktree ${tree}`)
  })

  test('accepts a trailing slash and runs from outside the repository', () => {
    const { fx, repo } = fixture()
    const tree = zstackCli(['HEAD'], repo, fx).stdout.trim()
    expect(zstackCli(['--remove', `${tree}/`], fx, fx).rc).toBe(0)
    expect(verifyDirs(fx)).toEqual([])
    expect(worktrees(repo)).not.toContain(`worktree ${tree}`)
  })

  test('rejects a verify-ro.*/tree directory that is not a linked worktree, and leaves it untouched', () => {
    const { fx, repo } = fixture()
    const fake = join(fx, 'verify-ro.fake', 'tree')
    mkdirSync(fake, { recursive: true })
    spawnSync('chmod', ['a-w', fake])
    const r = zstackCli(['--remove', fake], repo, fx)
    expect(r.rc).toBe(1)
    expect(r.stderr).toBe(`not a linked git worktree: ${fake}\n`)
    expect(existsSync(fake)).toBe(true)
    expect(writable(fake)).toBe(false)
  })

  test('removes a hand-made worktree in the layout too, with every file beside it (as the help says)', () => {
    const { fx, repo } = fixture()
    const tree = join(fx, 'verify-ro.hand', 'tree')
    expect(spawnSync('git', ['-C', repo, 'worktree', 'add', '-q', '--detach', tree, 'HEAD'], { env: replayEnv() }).status).toBe(0)
    writeFileSync(join(fx, 'verify-ro.hand', 'notes.txt'), 'x')
    expect(zstackCli(['--remove', tree], repo, fx).rc).toBe(0)
    expect(existsSync(join(fx, 'verify-ro.hand'))).toBe(false)
  })

  test('rejects the main worktree placed at a verify-ro.*/tree path', () => {
    const { fx } = fixture()
    const main = join(fx, 'verify-ro.main', 'tree')
    mkdirSync(main, { recursive: true })
    spawnSync('git', ['init', '-q', main], { env: replayEnv() })
    expect(zstackCli(['--remove', main], fx, fx).rc).toBe(1)
    expect(existsSync(join(main, '.git'))).toBe(true)
  })

  test('rejects a subdirectory of a real worktree', () => {
    const { fx, repo } = fixture()
    const tree = zstackCli(['HEAD'], repo, fx).stdout.trim()
    spawnSync('chmod', ['u+w', tree])
    const sub = join(tree, 'verify-ro.sub', 'tree')
    mkdirSync(sub, { recursive: true })
    expect(zstackCli(['--remove', sub], repo, fx).rc).toBe(1)
    expect(worktrees(repo)).toContain(`worktree ${tree}`)
  })

  test('rejects an arbitrary repository path with rc 2', () => {
    const { fx, repo } = fixture()
    const r = zstackCli(['--remove', repo], repo, fx)
    expect(r.rc).toBe(2)
    expect(r.stderr).toBe(`not a zstack-cli check worktree path: ${repo}\n`)
    expect(existsSync(join(repo, 'f'))).toBe(true)
  })

  test('rejects a missing or symlinked tree with rc 1', () => {
    const { fx, repo } = fixture()
    expect(zstackCli(['--remove', join(fx, 'verify-ro.none', 'tree')], repo, fx).rc).toBe(1)
    const tree = zstackCli(['HEAD'], repo, fx).stdout.trim()
    const link = join(fx, 'verify-ro.link')
    mkdirSync(link)
    symlinkSync(tree, join(link, 'tree'))
    const r = zstackCli(['--remove', join(link, 'tree')], repo, fx)
    expect(r.rc).toBe(1)
    expect(r.stderr).toBe(`no worktree directory at: ${join(link, 'tree')}\n`)
    expect(worktrees(repo)).toContain(`worktree ${tree}`)
  })
  test('an unusable TMPDIR exits 1 like mktemp -d, with no stack trace', () => {
    const { fx, repo } = fixture()
    const missing = join(fx, 'missing')
    const got = zstackCli(['HEAD'], repo, missing)
    expect(got.rc).toBe(1)
    expect(got.stdout).toBe('')
    expect(got.stderr).toStartWith(`zstack-cli check worktree: mkdtemp failed on ${missing}/verify-ro.XXXXXX: `)
    expect(got.stderr.split('\n').length).toBe(2)
  })

  test('TMPDIR with a trailing slash: the same unnormalised path bytes, and --remove takes them', () => {
    const { fx, repo } = fixture()
    const tmp = `${fx}/t/`
    mkdirSync(tmp)
    const b = zstackCli(['HEAD'], repo, tmp)
    expect(b.stdout).toMatch(new RegExp(`^${fx}/t//verify-ro\\.[A-Za-z0-9]{6}/tree\\n$`))
    expect(zstackCli(['--remove', b.stdout.trim()], repo, fx).rc).toBe(0)
    expect(verifyDirs(join(fx, 't'))).toEqual([])
  })
})

// The retired script's modes, stdout and stderr for these cases, captured from it
// before its deletion (macOS, non-root); FX stands for the fixture directory.
describe('zstack-cli check worktree: pinned outputs of the retired readonly-worktree script', () => {
  test('same layout and permissions: 700 dir, read-only tree and file, umask-default scratch', () => {
    const { fx, repo } = fixture()
    const tb = zstackCli(['HEAD'], repo, fx).stdout.trim()
    const modes = [join(tb, '..'), tb, join(tb, 'f'), join(tb, '..', 'target'), join(tb, '..', 'tmp')].map(
      (p) => statSync(p).mode & 0o777,
    )
    // captured under umask 022 as 700, 555, 444, 755, 755
    const u = process.umask()
    expect(modes).toEqual([0o700, 0o777 & ~u & ~0o222, 0o666 & ~u & ~0o222, 0o777 & ~u, 0o777 & ~u])
    expect(zstackCli(['--remove', tb], repo, fx).rc).toBe(0)
    expect(verifyDirs(fx)).toEqual([])
    expect(worktrees(repo)).not.toContain(`worktree ${tb}`)
  })

  test('same exit codes, stdout and stderr on every refusal', () => {
    const { fx, repo } = fixture()
    const fake = join(fx, 'verify-ro.fake', 'tree')
    mkdirSync(fake, { recursive: true })
    const link = join(fx, 'verify-ro.link')
    mkdirSync(link)
    symlinkSync(repo, join(link, 'tree'))
    const usage = 'usage: X [flags] [<sha>]\nsee `X --help`'
    const cases: [string[], number, string][] = [
      [[], 2, `error: give either <sha> or --remove PATH\n${usage}`],
      [['a', 'b'], 2, `error: Unexpected positional argument: "b"\n${usage}`],
      [['a', '--remove', 'b'], 2, `error: give either <sha> or --remove PATH\n${usage}`],
      [['nope'], 1, 'unknown commit: nope'],
      [['--remove'], 2, `error: Missing value for flag --remove. Expected: PATH\n${usage}`],
      [['--remove', repo], 2, 'not a X path: FX/r'],
      [['--remove', fake], 1, 'not a linked git worktree: FX/verify-ro.fake/tree'],
      [['--remove', join(link, 'tree')], 1, 'no worktree directory at: FX/verify-ro.link/tree'],
      [['--remove', join(fx, 'verify-ro.none', 'tree')], 1, 'no worktree directory at: FX/verify-ro.none/tree'],
    ]
    for (const [argv, rc, stderr] of cases) {
      const got = zstackCli(argv, repo, fx)
      expect(got.rc, JSON.stringify(argv)).toBe(rc)
      expect(got.stdout).toBe('')
      expect(got.stderr.replace(/zstack-cli check worktree/g, 'X').split(fx).join('FX')).toBe(`${stderr}\n`)
    }
  })
})
