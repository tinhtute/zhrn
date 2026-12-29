// The git reader against git itself: every answer equals what a one-off git command gives, over the
// repository layouts git supports, and every way the git process can fail is an error, never "absent".

import { afterAll, describe, expect, test } from 'bun:test'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

import { createGitReader, readHead } from '../../../src/plan/gitread'

const TIMEOUT = 60_000
const READER = resolve(import.meta.dir, '../../../src/plan/gitread.ts')
const CLI = resolve(import.meta.dir, '../../../src/cli.ts')
const GIT = Bun.which('git') ?? 'git'
const ROOT = mkdtempSync(join(realpathSync(tmpdir()), 'zstack-cli-gitread-'))
afterAll(() => rmSync(ROOT, { recursive: true, force: true }))

// This test may itself run inside a git hook: drop every inherited GIT_* variable.
const ENV: Record<string, string> = {}
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('GIT_')) ENV[k] = v
Object.assign(ENV, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
})

function git(cwd: string, ...args: string[]): Buffer {
  // A hook that never ends (a reader that holds the event loop) fails the test instead of hanging it.
  const r = spawnSync('git', args, { cwd, env: ENV, maxBuffer: 1 << 28, timeout: 30_000 })
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ' failed: ' + r.stderr.toString())
  return r.stdout
}

/** git's own answer; null when git says there is no such thing. */
function oracle(cwd: string, env: Record<string, string>, ...args: string[]): Buffer | null {
  const r = spawnSync('git', args, { cwd, env, maxBuffer: 1 << 28 })
  return r.status === 0 ? r.stdout : null
}

/** `git show <spec>` when the spec names a blob (git show prints a listing for a tree), else null. */
function blobOracle(cwd: string, env: Record<string, string>, spec: string): Buffer | null {
  return oracle(cwd, env, 'cat-file', '-t', spec)?.toString().trim() === 'blob' ? oracle(cwd, env, 'show', spec) : null
}

let seq = 0
function mkdir(name: string): string {
  const dir = join(ROOT, name + '-' + seq++)
  mkdirSync(dir, { recursive: true })
  return dir
}

function repo(name: string, ...initArgs: string[]): string {
  const dir = mkdir(name)
  git(dir, 'init', '-q', '-b', 'main', ...initArgs)
  mkdirSync(join(dir, 'dir'))
  writeFileSync(join(dir, 'a.md'), 'a v0\n')
  writeFileSync(join(dir, 'b.md'), 'b v0\n')
  writeFileSync(join(dir, 'dir', 'nested.md'), 'nested v0\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'init')
  return dir
}

const bytes = (value: Uint8Array | null): Buffer | null => (value === null ? null : Buffer.from(value))
const text = (value: Uint8Array | null): string | null => bytes(value)?.toString() ?? null

/** Every path in the index and at every revision, and every revision, against git. */
async function same(cwd: string, paths: string[], revs: string[], env: Record<string, string> = ENV): Promise<void> {
  const reader = createGitReader(cwd, { env })
  for (const path of paths) {
    expect(bytes(await reader.readIndexFile(path))).toEqual(blobOracle(cwd, env, ':0:' + path))
    for (const rev of revs) expect(bytes(await reader.readAt(rev, path))).toEqual(blobOracle(cwd, env, rev + ':' + path))
  }
  for (const rev of revs) expect(await reader.resolve(rev)).toBe(oracle(cwd, env, 'rev-parse', '--verify', '-q', rev)?.toString().trim() ?? null)
}

function stage(dir: string, path: string, content: string | Buffer, env: Record<string, string> = ENV): void {
  writeFileSync(join(dir, path), content)
  const r = spawnSync('git', ['add', '--', path], { cwd: dir, env })
  if (r.status !== 0) throw new Error('git add failed: ' + r.stderr.toString())
}

/** An environment whose `git cat-file` is this shell script; every other git command is the real one. */
function shim(catFile: string): Record<string, string> {
  const dir = mkdir('shim')
  writeFileSync(join(dir, 'git'), '#!/bin/sh\n[ "$1" = cat-file ] || exec "' + GIT + '" "$@"\n' + catFile + '\n')
  chmodSync(join(dir, 'git'), 0o755)
  return { ...ENV, PATH: dir + ':' + ENV.PATH }
}

const PATHS = ['a.md', 'b.md', 'dir/nested.md', 'dir', 'missing.md', 'a.md/x']

describe('same answers as git in every layout', () => {
  test('plain, loose then packed with deltas, packed refs and tags', async () => {
    const dir = repo('plain')
    const lines = Array.from({ length: 2000 }, (_, i) => 'line ' + i + ' ' + randomBytes(12).toString('hex'))
    for (let v = 0; v < 4; v++) {
      lines[v * 300] = 'edit ' + v
      stage(dir, 'big.txt', lines.join('\n') + '\n')
      git(dir, 'commit', '-q', '-m', 'v' + v)
    }
    git(dir, 'tag', '-a', '-m', 'annotated', 'v1', 'HEAD~1')
    stage(dir, 'a.md', 'a staged\n')
    const revs = ['HEAD', 'HEAD~2', 'main', 'refs/heads/main', 'refs/tags/v1', 'HEAD^{tree}', 'refs/heads/none', 'nope']
    await same(dir, [...PATHS, 'big.txt', './a.md', '/a.md', 'dir/../a.md', ''], revs)
    git(dir, 'gc', '-q', '--aggressive')
    expect(existsSync(join(dir, '.git', 'refs', 'heads', 'main'))).toBe(false)
    await same(dir, [...PATHS, 'big.txt'], revs)
    // rev-parse echoes a full id unchecked; the reader says whether the object exists.
    expect(await createGitReader(dir, { env: ENV }).resolve('0'.repeat(39) + '1')).toBeNull()
  }, TIMEOUT)

  test('linked worktree: its own index and HEAD, not the main one', async () => {
    const dir = repo('main-wt')
    const wt = join(mkdir('linked'), 'wt')
    git(dir, 'worktree', 'add', '-q', '-b', 'side', wt)
    stage(wt, 'a.md', 'a staged in the linked worktree\n')
    stage(dir, 'a.md', 'a staged in the main worktree\n')
    git(dir, 'commit', '-q', '-m', 'main moves on')
    await same(wt, PATHS, ['HEAD', 'refs/heads/side', 'refs/heads/main'])
    await same(join(wt, 'dir'), PATHS, ['HEAD'])
    expect(text(await createGitReader(wt, { env: ENV }).readIndexFile('a.md'))).toBe('a staged in the linked worktree\n')
    expect(await readHead(wt, ENV)).toBe(git(wt, 'rev-parse', 'HEAD').toString().trim())
  }, TIMEOUT)

  test('GIT_INDEX_FILE, absolute and relative', async () => {
    const dir = repo('index-file')
    git(dir, 'read-tree', '--index-output=.git/alt-index', 'HEAD')
    for (const file of [join(dir, '.git/alt-index'), '.git/alt-index']) {
      const env = { ...ENV, GIT_INDEX_FILE: file }
      stage(dir, 'a.md', 'staged in ' + file, env)
      await same(dir, PATHS, ['HEAD'], env)
      expect(text(await createGitReader(dir, { env }).readIndexFile('a.md'))).toBe('staged in ' + file)
    }
  }, TIMEOUT)

  test('sha256, reftable, split index, index v4, alternates, replace refs', async () => {
    const sha256 = repo('sha256', '--object-format=sha256')
    expect(await createGitReader(sha256, { env: ENV }).resolve('HEAD')).toMatch(/^[0-9a-f]{64}$/)
    const split = repo('split')
    git(split, 'update-index', '--split-index')
    const v4 = repo('index-v4')
    git(v4, 'update-index', '--index-version', '4')
    const origin = repo('origin')
    git(origin, 'gc', '-q')
    const alternates = mkdir('alternates')
    git(alternates, 'clone', '-q', '--shared', origin, '.')
    expect(existsSync(join(alternates, '.git/objects/info/alternates'))).toBe(true)
    const replaced = repo('replace')
    git(replaced, 'replace', git(replaced, 'rev-parse', 'HEAD:a.md').toString().trim(), git(replaced, 'rev-parse', 'HEAD:b.md').toString().trim())
    const dirs = [sha256, split, v4, alternates, replaced]
    if (spawnSync('git', ['init', '-q', '--ref-format=reftable', mkdir('probe')], { env: ENV }).status === 0) dirs.push(repo('reftable', '--ref-format=reftable'))
    for (const dir of dirs) {
      await same(dir, PATHS, ['HEAD', 'refs/heads/main'])
      stage(dir, 'dir/nested.md', 'nested staged\n')
      await same(dir, PATHS, ['HEAD'])
      expect(await readHead(dir, ENV)).toBe(git(dir, 'rev-parse', 'HEAD').toString().trim())
    }
    expect(readdirSync(join(split, '.git')).some((n) => n.startsWith('sharedindex.'))).toBe(true)
  }, TIMEOUT)

  test('HEAD of a packed branch, a branch with an odd name, another GIT_DIR', async () => {
    const dir = repo('head')
    git(dir, 'branch', 'x')
    git(dir, 'checkout', '-q', '-b', 'x\u00a0')
    git(dir, 'commit', '-q', '--allow-empty', '-m', 'odd')
    expect(await readHead(dir, ENV)).toBe(git(dir, 'rev-parse', 'HEAD').toString().trim())
    git(dir, 'pack-refs', '--all')
    expect(await readHead(dir, ENV)).toBe(git(dir, 'rev-parse', 'HEAD').toString().trim())
    const other = repo('head-other')
    git(other, 'commit', '-q', '--allow-empty', '-m', 'other')
    expect(await readHead(other, { ...ENV, GIT_DIR: join(dir, '.git') })).toBe(git(dir, 'rev-parse', 'HEAD').toString().trim())
  }, TIMEOUT)

  test('unborn branch: null; outside a repository: an error', async () => {
    const unborn = mkdir('unborn')
    git(unborn, 'init', '-q', '-b', 'main')
    const reader = createGitReader(unborn, { env: ENV })
    expect(await reader.resolve('HEAD')).toBeNull()
    expect(await reader.readIndexFile('a.md')).toBeNull()
    expect(await readHead(unborn, ENV)).toBeNull()
    const outside = createGitReader(mkdir('not-a-repo'), { env: { ...ENV, GIT_CEILING_DIRECTORIES: ROOT } })
    await expect(outside.readIndexFile('a.md')).rejects.toThrow(/git cat-file failed \(exit 128\)/)
  }, TIMEOUT)
})

describe('same answers as git for every entry', () => {
  test('paths with spaces, quotes, newlines, a final carriage return and bytes that are not UTF-8', async () => {
    const dir = repo('odd-paths')
    const oid = git(dir, 'rev-parse', ':a.md').toString().trim()
    const odd = [' lead and trail ', 'q"uo\'te\\.md', 'new\nline.md', 'cr\r', 'cr\r\nlf.md', 'tab\t.md', 'é — ü.md', 'x missing']
    const entries = odd.map((p) => Buffer.from('100644 ' + oid + '\t' + p + '\0'))
    entries.push(Buffer.concat([Buffer.from('100644 ' + oid + '\tcaf'), Buffer.from([0xe9]), Buffer.from('.md\0')]))
    const r = spawnSync('git', ['update-index', '-z', '--index-info'], { cwd: dir, env: ENV, input: Buffer.concat(entries) })
    expect(r.status).toBe(0)
    git(dir, 'commit', '-q', '-m', 'odd')
    expect(git(dir, 'ls-files', '-z').includes(Buffer.from([0x66, 0xe9, 0x2e]))).toBe(true)
    const reader = createGitReader(dir, { env: ENV })
    for (const path of odd) {
      expect(text(await reader.readIndexFile(path))).toBe('a v0\n')
      expect(text(await reader.readAt('HEAD', path))).toBe('a v0\n')
    }
    // Such a name decodes to U+FFFD, which is another path; an absent odd path is absent as well.
    for (const path of ['caf\u{fffd}.md', 'no\nsuch', 'no\r', 'a.md\0x']) {
      expect(await reader.readIndexFile(path)).toBeNull()
      expect(await reader.readAt('HEAD', path)).toBeNull()
    }
    expect(text(await reader.readIndexFile('b.md'))).toBe('b v0\n') // the answers are still in step
    await expect(reader.resolve('HEAD\ninfo HEAD')).rejects.toThrow(/cannot be asked/)
  }, TIMEOUT)

  test('submodule and symlink entries', async () => {
    const dir = repo('entries')
    symlinkSync('a.md', join(dir, 'link'))
    git(dir, 'add', 'link')
    git(dir, 'update-index', '--add', '--cacheinfo', '160000,' + '1'.repeat(40) + ',sub')
    git(dir, 'commit', '-q', '-m', 'entries')
    await same(dir, ['link', 'sub', 'sub/a.md', 'a.md'], ['HEAD'])
    const reader = createGitReader(dir, { env: ENV })
    expect(text(await reader.readIndexFile('link'))).toBe('a.md')
    expect(await reader.readIndexFile('sub')).toBeNull()
  }, TIMEOUT)

  test('blobs: empty, with NUL bytes, without a final newline, several MB; reads asked at once', async () => {
    const dir = repo('blobs')
    const blobs: Record<string, Buffer> = {
      empty: Buffer.alloc(0),
      nul: Buffer.from('a\0b\n\0'),
      header: Buffer.from('1'.repeat(40) + ' blob 3\nabc\n'),
      big: randomBytes(5_000_000),
    }
    for (const [path, content] of Object.entries(blobs)) stage(dir, path, content)
    git(dir, 'commit', '-q', '-m', 'blobs')
    const reader = createGitReader(dir, { env: ENV })
    const names = [...Object.keys(blobs), ...Object.keys(blobs).reverse()]
    const got = await Promise.all(names.flatMap((p) => [reader.readIndexFile(p), reader.readAt('HEAD', p)]))
    names.forEach((p, i) => {
      for (const one of [got[2 * i], got[2 * i + 1]]) expect(bytes(one ?? null)?.equals(blobs[p] ?? Buffer.alloc(1))).toBe(true)
    })
  }, TIMEOUT)

  test('an index changed after the first read is read again', async () => {
    const dir = repo('index-change')
    const reader = createGitReader(dir, { env: ENV })
    expect(text(await reader.readIndexFile('a.md'))).toBe('a v0\n')
    stage(dir, 'a.md', 'a v1\n')
    expect(text(await reader.readIndexFile('a.md'))).toBe('a v1\n')
    const env = { ...ENV, GIT_INDEX_FILE: join(dir, '.git', 'alt-index') }
    git(dir, 'read-tree', '--index-output=.git/alt-index', 'HEAD')
    const alt = createGitReader(dir, { env })
    expect(text(await alt.readIndexFile('a.md'))).toBe('a v0\n')
    stage(dir, 'a.md', 'a v2\n', env)
    expect(text(await alt.readIndexFile('a.md'))).toBe('a v2\n')
  }, TIMEOUT)
})

describe('inside a pre-commit hook', () => {
  /** Commits with a hook that reads every path; the index git names there, and what was read. */
  function hooked(dir: string, args: string[]): { index: string; files: Record<string, string | null>; head: string } {
    const out = mkdir('hook-out')
    writeFileSync(
      join(out, 'hook.ts'),
      `import { createGitReader } from ${JSON.stringify(READER)}
const reader = createGitReader(process.cwd())
const files: Record<string, string | null> = {}
for (const p of ['a.md', 'b.md']) files[p] = Buffer.from((await reader.readIndexFile(p)) ?? 'ABSENT').toString()
await Bun.write(${JSON.stringify(join(out, 'result.json'))}, JSON.stringify({ index: process.env.GIT_INDEX_FILE, files, head: await reader.resolve('HEAD') }))
`,
    )
    const hook = join(resolve(dir, git(dir, 'rev-parse', '--git-common-dir').toString().trim()), 'hooks', 'pre-commit')
    mkdirSync(resolve(hook, '..'), { recursive: true })
    writeFileSync(hook, '#!/bin/sh\nexec "' + process.execPath + '" "' + join(out, 'hook.ts') + '"\n')
    chmodSync(hook, 0o755)
    const head = git(dir, 'rev-parse', 'HEAD').toString().trim()
    git(dir, 'commit', '-q', '-m', 'hooked', ...args)
    const result = JSON.parse(readFileSync(join(out, 'result.json'), 'utf8'))
    expect(result.head).toBe(head)
    return result
  }

  test('commit, commit -a and commit <path> each read the index being committed', () => {
    const dir = repo('hook')
    stage(dir, 'a.md', 'a staged\n')
    writeFileSync(join(dir, 'a.md'), 'a worktree only\n')
    const plain = hooked(dir, [])
    expect(basename(plain.index)).toBe('index')
    expect(plain.files).toEqual({ 'a.md': 'a staged\n', 'b.md': 'b v0\n' })
    const all = hooked(dir, ['-a'])
    expect(basename(all.index)).toBe('index.lock')
    expect(all.files).toEqual({ 'a.md': 'a worktree only\n', 'b.md': 'b v0\n' })
    stage(dir, 'a.md', 'a staged, not committed\n')
    writeFileSync(join(dir, 'b.md'), 'b by path\n')
    const partial = hooked(dir, ['b.md'])
    expect(basename(partial.index)).toMatch(/^next-index-\d+\.lock$/)
    expect(partial.files).toEqual({ 'a.md': 'a worktree only\n', 'b.md': 'b by path\n' })
  }, TIMEOUT)

  test('commit -a in a linked worktree', () => {
    const wt = join(mkdir('hook-linked'), 'wt')
    git(repo('hook-main'), 'worktree', 'add', '-q', '-b', 'side', wt)
    writeFileSync(join(wt, 'b.md'), 'b linked\n')
    const r = hooked(wt, ['-a'])
    expect(r.index).toContain('/worktrees/')
    expect(r.files).toEqual({ 'a.md': 'a v0\n', 'b.md': 'b linked\n' })
  }, TIMEOUT)
})

describe('mergeBase equals git merge-base', () => {
  const commitTree = (dir: string, ...parents: string[]): string =>
    git(dir, 'commit-tree', 'HEAD^{tree}', '-m', 'c' + seq++, ...parents.flatMap((p) => ['-p', p])).toString().trim()

  test('ancestors, forks, merges, two bases, unrelated and long histories', async () => {
    const dir = repo('merge-base')
    const root = commitTree(dir)
    const lone = commitTree(dir)
    const x = commitTree(dir, root)
    const y = commitTree(dir, root)
    const xy = commitTree(dir, x, y)
    const yx = commitTree(dir, y, x)
    let far = xy
    for (let i = 0; i < 40; i++) far = commitTree(dir, far)
    git(dir, 'tag', '-a', '-m', 't', 'tagged', x)
    const revs = [root, lone, x, y, xy, yx, far, far + '~3', 'tagged']
    expect(git(dir, 'merge-base', '--all', xy, yx).toString().trim().split('\n').length).toBe(2)
    const reader = createGitReader(dir, { env: ENV })
    for (const a of revs) for (const b of revs) expect(await reader.mergeBase(a, b)).toBe(oracle(dir, ENV, 'merge-base', a, b)?.toString().trim() ?? null)
    expect(await reader.mergeBase(root, lone)).toBeNull()
    await expect(reader.mergeBase('HEAD', 'refs/heads/none')).rejects.toThrow(/git merge-base failed/)

    // A shallow file cuts history that the objects still hold.
    writeFileSync(join(dir, '.git', 'shallow'), x + '\n')
    expect(oracle(dir, ENV, 'merge-base', root, x)).toBeNull()
    expect(await createGitReader(dir, { env: ENV }).mergeBase(root, x)).toBeNull()
    rmSync(join(dir, '.git', 'shallow'))
    const grafts = join(dir, '.git', 'info', 'grafts')
    writeFileSync(grafts, x + '\n')
    expect(await createGitReader(dir, { env: ENV }).mergeBase(root, x)).toBeNull()
    renameSync(grafts, grafts + '-elsewhere')
    expect(await createGitReader(dir, { env: { ...ENV, GIT_GRAFT_FILE: grafts + '-elsewhere' } }).mergeBase(root, x)).toBeNull()
  }, TIMEOUT)
})

describe('a failing git is an error on every read, never "absent"', () => {
  const OID = '1'.repeat(40)
  const failures: [name: string, env: () => Record<string, string>, error: RegExp][] = [
    ['git is not installed', () => ({ ...ENV, PATH: mkdir('empty') }), /cannot run git/],
    ['git is older than 2.36', () => shim('echo "error: unknown option" >&2; exit 129'), /needs git 2\.36 or newer/],
    ['git is killed', () => shim('read -r line; kill -9 $$'), /git cat-file failed \(SIGKILL\)/],
    ['git ends before it answers', () => shim('read -r line; echo broken >&2; exit 3'), /git cat-file failed \(exit 3\): broken/],
    ['git ends inside the content', () => shim('read -r line; printf "' + OID + ' blob 100\\nabc"'), /git cat-file failed \(exit 0\)/],
    ['git ends inside the header', () => shim('read -r line; printf "' + OID + ' blob"'), /git cat-file failed \(exit 0\)/],
    ['the header is malformed', () => shim('while read -r line; do echo "' + OID + ' blob many"; done'), /a line that is no answer/],
    ['the answer is for another name', () => shim('while read -r line; do echo "other missing"; done'), /a line that is no answer/],
    ['the content is longer than its header says', () => shim('while read -r line; do printf "' + OID + ' blob 3\\nabcd\\n"; done'), /does not end where its header says/],
  ]
  for (const [name, env, error] of failures) {
    test(name, async () => {
      const reader = createGitReader(repo('failing'), { env: env() })
      await expect(reader.readIndexFile('a.md')).rejects.toThrow(error)
      await expect(reader.readAt('HEAD', 'a.md')).rejects.toThrow(error)
      await expect(reader.resolve('HEAD')).rejects.toThrow(error)
      await expect(reader.mergeBase('HEAD', 'HEAD')).rejects.toThrow(error)
    }, TIMEOUT)
  }

  test('an entry whose object is lost or damaged', async () => {
    const LOST = /its object is missing or damaged/
    const lose = (dir: string, name: string, content?: string): void => {
      const oid = git(dir, 'rev-parse', name).toString().trim()
      const file = join(dir, '.git', 'objects', oid.slice(0, 2), oid.slice(2))
      rmSync(file, { force: true })
      if (content !== undefined) writeFileSync(file, content)
    }
    for (const damage of [undefined, '', 'garbage']) {
      const dir = repo('lost blob')
      stage(dir, 'space name', 'x')
      git(dir, 'commit', '-q', '-m', 'more')
      lose(dir, 'HEAD:dir/nested.md', damage)
      for (const read of ['readIndexFile', 'readAt'] as const) {
        const ask = (reader: ReturnType<typeof createGitReader>, path: string) => (read === 'readAt' ? reader.readAt('HEAD', path) : reader.readIndexFile(path))
        const reader = createGitReader(dir, { env: { ...ENV, GIT_LITERAL_PATHSPECS: '1' } })
        for (const path of ['none.md', 'name', 'dir/none', 'none/nested.md', 'dir', '/a.md']) expect(await ask(reader, path)).toBeNull()
        await expect(ask(reader, 'dir/nested.md')).rejects.toThrow(LOST)
        await expect(reader.resolve('HEAD')).rejects.toThrow(LOST)
      }
    }
    for (const name of ['HEAD:dir', 'HEAD^{tree}', 'HEAD']) {
      const dir = repo('lost tree')
      lose(dir, name)
      await expect(createGitReader(dir, { env: ENV }).readAt('HEAD', 'dir/nested.md')).rejects.toThrow(LOST)
      expect(await createGitReader(dir, { env: ENV }).readAt(OID, 'a.md')).toBeNull()
    }
  }, TIMEOUT)

  test('zstack-cli plan guard refuses with each of them', () => {
    const dir = repo('guard')
    const zstackCli = (env: Record<string, string>, ...args: string[]) => spawnSync(process.execPath, [CLI, 'plan', ...args], { cwd: dir, env, encoding: 'utf8' })
    const made = zstackCli(ENV, 'new', 'alpha', '--lane', 'high-risk', '--phase', 'one', '--classes', 'unit', '--proof', 'true')
    expect(made.stderr + made.stdout + made.status).toEndWith('0')
    git(dir, 'add', '.')
    expect(zstackCli(ENV, 'guard', '--staged').status).toBe(0)
    for (const [name, env] of failures.slice(1)) {
      const r = zstackCli(env(), 'guard', '--staged')
      expect([name, r.status === 0]).toEqual([name, false])
    }
  }, TIMEOUT)
})

describe('the git process and the runtime', () => {
  /** Runs a script with `reader` in scope; every cat-file process writes its pid to a file. */
  function start(body: string, catFile = 'exec "' + GIT + '" "$@"') {
    const dir = repo('process')
    const out = mkdir('process-out')
    const pids = join(out, 'pids')
    writeFileSync(join(out, 'run.ts'), `import { createGitReader } from ${JSON.stringify(READER)}\nconst reader = createGitReader(process.cwd())\n${body}\n`)
    const child = spawn(process.execPath, [join(out, 'run.ts')], { cwd: dir, env: shim('echo $$ >>"' + pids + '"\n' + catFile), stdio: ['ignore', 'pipe', 'inherit'], timeout: 20_000 })
    let printed = ''
    child.stdout.on('data', (d) => (printed += d))
    const closed = new Promise<{ code: number | null; signal: string | null }>((done) => child.on('exit', (code, signal) => done({ code, signal })))
    const alive = (): number[] =>
      (existsSync(pids) ? readFileSync(pids, 'utf8').trim().split('\n').map(Number) : []).filter((pid) => {
        try {
          return process.kill(pid, 0)
        } catch {
          return false
        }
      })
    return { child, closed, printed: () => printed, pids: () => readFileSync(pids, 'utf8').trim().split('\n').length, alive }
  }

  async function until(what: string, done: () => boolean): Promise<void> {
    for (const end = Date.now() + 10_000; !done(); await Bun.sleep(10)) if (Date.now() > end) throw new Error('timed out: ' + what)
  }

  test('a slow answer is waited for, and an idle reader lets the runtime end', async () => {
    const run = start("console.log(Buffer.from((await reader.readIndexFile('a.md')) ?? 'ABSENT').toString())", 'sleep 1; exec "' + GIT + '" "$@"')
    expect(await run.closed).toEqual({ code: 0, signal: null })
    await until('output', () => run.printed() !== '')
    expect(run.printed()).toBe('a v0\n\n')
    await until('git to end', () => run.alive().length === 0)
  }, TIMEOUT)

  test('no git process is left after an exit, a changed index, SIGTERM or SIGKILL, even with a background child', async () => {
    const read = "await reader.readIndexFile('a.md')\n"
    const exit = start(read + "Bun.spawnSync(['git', 'rm', '-q', '--cached', 'b.md'])\n" + read + "Bun.spawnSync(['sh', '-c', 'sleep 20 >/dev/null 2>&1 & echo $!'], { stdout: 'inherit' })\nprocess.exit(1)")
    expect((await exit.closed).code).toBe(1)
    await until('git to end', () => exit.alive().length === 0)
    expect(exit.pids()).toBe(2)
    await until('output', () => exit.printed() !== '')
    process.kill(Number(exit.printed())) // the background child was still there; throws if it was not
    for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
      const idle = start(read + "console.log('ready')\nsetInterval(() => {}, 1000)")
      await until('ready', () => idle.printed() !== '')
      const reading = start(read, 'exec cat >/dev/null')
      await until('git to start', () => reading.alive().length === 1)
      for (const run of [idle, reading]) {
        run.child.kill(signal)
        expect((await run.closed).signal).toBe(signal)
        await until('git to end', () => run.alive().length === 0)
      }
    }
  }, TIMEOUT)
})
