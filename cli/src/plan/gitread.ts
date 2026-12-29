// The git reader for `zstack-cli plan`: one long-running `git cat-file --batch-command` answers every
// blob and revision read, so git itself is the only code that knows the repository's layout.
//
// `null` means git answered that there is no such blob or revision. Every failure of the git
// process (git missing or too old, a killed child, a short read, a line that is no answer)
// throws, now and on every later read: the guard must fail closed on it, never read it as "absent".
// So does a file git has an entry for but cannot read, a lost or damaged object.
// Paths are repository-root-relative, as in `git show :path`. Only the index is watched for changes:
// refs must stay still while a reader is open.
//
// The process starts with the reader, so it is ready by the time the caller's first own git call
// returns. It holds the event loop only while a read is pending: held longer, the caller could
// not end; held shorter, the runtime could exit in the middle of a read. It ends when its stdin
// closes, which the kernel does however this process dies.

import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve as resolvePath } from 'node:path'

import { findRoot } from './select'
import type { GitReader } from './types'

export type { GitReader }

type Env = Record<string, string | undefined>

export interface GitReaderOptions {
  /** Environment handed to git; default `process.env`. */
  env?: Env
}

interface GitObject {
  oid: string
  type: string
  data: Buffer
}

const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const HEADER = /^([0-9a-f]{40}|[0-9a-f]{64}) ([a-z]+) (\d+)$/
// git's exit code for an option it does not know: here --batch-command, new in git 2.36.
const USAGE_EXIT = 129
/** Commits mergeBase walks before it asks `git merge-base`, which costs a process start. */
const WALK_LIMIT = 32

class CatFile {
  private readonly proc
  private rest: Buffer = Buffer.alloc(0)

  constructor(cwd: string, env: Env) {
    this.proc = Bun.spawn(['git', 'cat-file', '--batch-command'], { cwd, env, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' })
    this.hold(false)
  }

  /** Whether this process may keep the runtime from exiting. */
  private hold(on: boolean): void {
    for (const handle of [this.proc, this.proc.stdin]) on ? handle.ref() : handle.unref()
  }

  /** One request, one answer; the caller never overlaps two. null: git has no such object. */
  async ask(command: 'info' | 'contents', name: string): Promise<GitObject | null> {
    // A request is one line: such a name would be read as two, and shift every later answer.
    if (/[\n\0]|\r$/.test(name)) throw new Error('git cat-file cannot be asked for ' + JSON.stringify(name))
    this.hold(true)
    try {
      this.send(command + ' ' + name + '\n')
      let end: number
      while ((end = this.rest.indexOf(10)) < 0) this.rest = Buffer.concat([this.rest, await this.chunk()])
      const line = this.rest.subarray(0, end)
      this.rest = this.rest.subarray(end + 1)
      const header = HEADER.exec(line.toString('latin1'))
      if (header === null) {
        // "submodule": a gitlink whose commit lives in the submodule's own object store.
        if (line.equals(Buffer.from(name + ' missing')) || line.equals(Buffer.from(name + ' ambiguous')) || /^[0-9a-f]+ submodule$/.test(line.toString('latin1'))) return null
        throw new Error('git cat-file gave a line that is no answer: ' + JSON.stringify(line.toString('utf8', 0, 200)))
      }
      const size = command === 'info' ? 0 : Number(header[3])
      const data = Buffer.allocUnsafe(command === 'info' ? 0 : size + 1)
      for (let got = 0; got < data.length; ) {
        if (this.rest.length === 0) this.rest = await this.chunk()
        const n = this.rest.copy(data, got)
        this.rest = this.rest.subarray(n)
        got += n
      }
      if (data.length > 0 && data[size] !== 10) throw new Error('git cat-file content does not end where its header says')
      return { oid: header[1] ?? '', type: header[2] ?? '', data: data.subarray(0, size) }
    } finally {
      this.hold(false)
    }
  }

  /** Closes stdin: git ends by itself. */
  end(): void {
    void Promise.resolve(this.proc.stdin.end()).catch(() => {})
  }

  private send(text: string): void {
    // A dead child shows as the end of its output, with its exit code; a failed write adds nothing.
    try {
      void this.proc.stdin.write(text)
      void Promise.resolve(this.proc.stdin.flush()).catch(() => {})
    } catch {}
  }

  private async chunk(): Promise<Buffer> {
    // A reader kept between reads would hold the event loop even though the process is let go.
    const reader = this.proc.stdout.getReader()
    const { done, value } = await reader.read().finally(() => reader.releaseLock())
    if (!done) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
    const code = await this.proc.exited
    if (code === USAGE_EXIT) throw new Error('zstack-cli plan needs git 2.36 or newer (git cat-file --batch-command); the git on PATH is older')
    throw new Error('git cat-file failed (' + (this.proc.signalCode ?? 'exit ' + code) + '): ' + (await new Response(this.proc.stderr).text()).trim())
  }
}

/** The git dir of the worktree at cwd and the one it shares, from disk; null when only git can tell. */
function gitDirs(cwd: string, env: Env): { own: string; common: string } | null {
  if (env.GIT_COMMON_DIR || env.GIT_NAMESPACE || env.GIT_GRAFT_FILE || env.GIT_SHALLOW_FILE) return null
  try {
    const root = env.GIT_DIR ? cwd : findRoot(cwd)
    if (root === null) return null
    let own = resolvePath(root, env.GIT_DIR || '.git')
    if (statSync(own).isFile()) own = resolvePath(root, /^gitdir: (.+)\n?$/.exec(readFileSync(own, 'utf8'))?.[1] ?? '')
    if (!existsSync(join(own, 'HEAD'))) return null // not a git dir: git looks further up
    const shared = join(own, 'commondir')
    return { own, common: existsSync(shared) ? resolvePath(own, readFileSync(shared, 'utf8').trim()) : own }
  } catch {
    return null
  }
}

/**
 * HEAD's commit id, or null. Most verbs read nothing else, so a detached HEAD or a loose branch
 * file is read here, without a git process; anything else (packed or unborn branch, reftable) is git's.
 */
export async function readHead(cwd: string, env: Env = process.env): Promise<string | null> {
  const dirs = gitDirs(cwd, env)
  try {
    if (dirs !== null) {
      let head = readFileSync(join(dirs.own, 'HEAD'), 'utf8').replace(/\n$/, '')
      const branch = /^ref: (refs\/heads\/(?!.*\.\.)\S+)$/.exec(head)?.[1]
      if (branch !== undefined) head = readFileSync(join(dirs.common, branch), 'utf8').replace(/\n$/, '')
      if (OID.test(head)) return head
    }
  } catch {}
  return createGitReader(cwd, { env }).resolve('HEAD')
}

export function createGitReader(cwd: string, options: GitReaderOptions = {}): GitReader {
  const env = options.env ?? process.env
  const dirs = gitDirs(cwd, env)
  const indexFile = env.GIT_INDEX_FILE ? resolvePath(cwd, env.GIT_INDEX_FILE) : dirs && join(dirs.own, 'index')
  let git: CatFile | undefined
  let failure: unknown
  let indexSeen: string | null | undefined
  let last: Promise<unknown> = Promise.resolve()

  const start = (): void => {
    try {
      git = new CatFile(cwd, env)
    } catch (e) {
      failure = new Error('cannot run git: ' + (e instanceof Error ? e.message : String(e)))
    }
  }
  start()

  /** Which index file is on disk now; null when that cannot be told. */
  const indexNow = (): string | null => {
    try {
      const s = statSync(indexFile ?? '', { bigint: true })
      return s.ino + ' ' + s.mtimeNs + ' ' + s.size
    } catch {
      return null
    }
  }

  // Reads run one after another, and the first failure is every later read's answer.
  const ask = (command: 'info' | 'contents', name: string, index = false): Promise<GitObject | null> => {
    const answer = last.then(async () => {
      // git reads the index once per process, so a changed index needs a new process.
      const now = index ? indexNow() : null
      if (index && failure === undefined && indexSeen !== undefined && (now === null || now !== indexSeen)) {
        git?.end()
        start()
      }
      if (index) indexSeen = now
      if (failure !== undefined || git === undefined) throw failure
      try {
        return await git.ask(command, name)
      } catch (e) {
        failure = e
        git.end()
        throw e
      }
    })
    last = answer.catch(() => {})
    return answer
  }

  const run = (...args: string[]): string | null => {
    const r = Bun.spawnSync(['git', ...args], { cwd, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
    if (r.exitCode === 0) return r.stdout.toString().trim()
    if (r.exitCode === 1 && r.stdout.length === 0) return null
    throw new Error('git ' + args[0] + ' failed (' + (r.signalCode ?? 'exit ' + r.exitCode) + '): ' + r.stderr.toString().trim())
  }

  // git answers "missing" for a path it does not have and for one whose object is lost or damaged.
  // The entry tells them apart; a submodule's (mode 160000) never has its object here.
  const inIndex = (path: string): boolean => {
    const entries = run('--no-literal-pathspecs', 'ls-files', '-s', '-z', '--full-name', '--', ':(top,literal)' + path) ?? ''
    return entries.split('\0').some((e) => /^(?!160000)\d+ \w+ 0\t/.test(e) && e.slice(e.indexOf('\t') + 1) === path)
  }
  const inTree = async (rev: string, path: string): Promise<boolean> => {
    const cut = path.lastIndexOf('/')
    const dir = path.slice(0, Math.max(cut, 0))
    const tree = await ask('contents', rev + ':' + dir)
    if (tree === null && dir !== '') return inTree(rev, dir)
    // No root tree: rev has lost it, or is a ref to a lost commit, or names nothing, as a full id of no object does.
    if (tree === null) return (await ask('info', rev)) !== null || (!OID.test(rev) && run('rev-parse', '--verify', '--quiet', rev) !== null)
    const name = Buffer.from(path.slice(cut + 1))
    for (let at = 0; tree.type === 'tree' && at < tree.data.length; ) {
      const end = tree.data.indexOf(0, at)
      const space = tree.data.indexOf(32, at)
      if (tree.data.subarray(space + 1, end).equals(name)) return tree.data.toString('latin1', at, space) !== '160000'
      at = end + 1 + tree.oid.length / 2
    }
    return false
  }

  const blob = async (rev: string, path: string, index = false): Promise<Uint8Array | null> => {
    if (path.includes('\0')) return null // no path holds one, and git would read only what is before it
    let name = rev + ':' + path
    // A request is one line, and git drops a carriage return at its end: such a name goes as an argument.
    if (/\n|\r$/.test(name)) {
      const oid = run('rev-parse', '--verify', '--quiet', name)
      if (oid === null) return null
      name = oid
    }
    const object = await ask('contents', name, index)
    // No entry has an empty, "." or ".." part.
    const entry = object === null && !/(^|\/)\.{0,2}(\/|$)/.test(path) && (index ? inIndex(path) : await inTree(rev, path))
    if (entry) throw (failure = new Error('git cannot read ' + JSON.stringify(rev + ':' + path) + ': its object is missing or damaged'))
    return object?.type === 'blob' ? object.data : null
  }

  return {
    readIndexFile: (path) => blob(':0', path, true),
    readAt: (rev, path) => blob(rev, path),
    async resolve(rev) {
      return (await ask('info', rev))?.oid ?? null
    },
    async mergeBase(a, b) {
      // An ancestor of b is its own merge base with b: on b's first-parent line, the usual place of a
      // fork point, that is seen without another process. git cuts history at a shallow or graft file.
      if (dirs !== null && !existsSync(join(dirs.common, 'shallow')) && !existsSync(join(dirs.common, 'info/grafts'))) {
        const from = (await ask('info', a + '^{commit}'))?.oid
        let at: string | undefined = b + '^{commit}'
        for (let i = 0; from !== undefined && at !== undefined && i < WALK_LIMIT; i++) {
          const commit = await ask('contents', at)
          if (commit?.oid === from) return from
          at = /^tree \w+\nparent (\w+)\n/.exec(commit?.data.toString('latin1') ?? '')?.[1]
        }
      }
      return run('merge-base', a, b)
    },
  }
}
