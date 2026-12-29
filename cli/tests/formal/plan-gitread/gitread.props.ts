// fast-check differential of the git reader (cli/src/plan/gitread.ts) against the
// git binary, written against the module so the pass check runs it on the real file and the
// broken check on a mutant of it. Coverage: real code, sampled: each run builds a seeded
// 20-commit DAG (merges, skewed committer dates, a 200-line blob edited one line per commit
// in a subtree), then compares mergeBase with `git merge-base` and readAt/resolve with the
// bytes and shas it wrote, loose and again after `git repack -adq` (packs, deltas).

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asyncProperty, integer, noShrink } from 'fast-check'
import type * as GitRead from '../../../src/plan/gitread'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof GitRead, 'createGitReader'>

const COMMITS = 20
const PAIRS = 40

/** process.env without GIT_* (a hook may set GIT_DIR), and without user or system git config. */
function cleanEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@x', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@x' }
}

function git(repo: string, env: Record<string, string | undefined>, args: string[], input?: string): string {
  const r = Bun.spawnSync(['git', '-C', repo, ...args], { env, stdin: input === undefined ? undefined : Buffer.from(input) })
  if (r.exitCode !== 0 && args[0] !== 'merge-base') throw new Error(`git ${args.join(' ')}: ${r.stderr.toString()}`)
  return r.stdout.toString().trim()
}

export interface Tally {
  pairs: number
  /** Pairs for which the reader started git merge-base; it answered the others by its own walk. */
  asked: number
}

/** One seeded DAG: returns the first disagreement with git, or null. */
export async function differential(m: M, seed: number, tally: Tally): Promise<string | null> {
  const env = cleanEnv()
  const repo = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-gitread-'))
  try {
    let s = seed >>> 0
    const rnd = (n: number): number => {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0
      return (s >>> 8) % n
    }
    git(repo, env, ['init', '-q'])
    // The reader's git notes each merge-base it is asked for.
    const shim = join(repo, 'shim')
    mkdirSync(shim)
    writeFileSync(join(shim, 'log'), '')
    writeFileSync(join(shim, 'git'), `#!/bin/sh\n[ "$1" != merge-base ] || echo x >>"${shim}/log"\nexec "${Bun.which('git')}" "$@"\n`, { mode: 0o755 })
    const shas: string[] = []
    const bodies: string[] = []
    let body = 'line\n'.repeat(200)
    for (let i = 0; i < COMMITS; i++) {
      body = body.replace('line', `L${i}`)
      const blob = git(repo, env, ['hash-object', '-w', '--stdin'], body)
      const sub = git(repo, env, ['mktree'], `100644 blob ${blob}\tf\n`)
      const tree = git(repo, env, ['mktree'], `100644 blob ${blob}\tf.txt\n040000 tree ${sub}\td\n`)
      const parents = i === 0 ? [] : [...new Set([shas[rnd(i)]!, ...(rnd(2) === 0 ? [shas[rnd(i)]!] : [])])]
      const date = 1700000000 + rnd(100000)
      shas.push(git(repo, { ...env, GIT_COMMITTER_DATE: `${date} +0000` }, ['commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', `c${i}`]))
      bodies.push(body)
    }
    for (const packed of [false, true]) {
      if (packed) {
        git(repo, env, ['update-ref', 'refs/heads/main', shas[COMMITS - 1]!])
        git(repo, env, ['repack', '-adq'])
      }
      const reader = m.createGitReader(repo, { env: { ...env, PATH: `${shim}:${env.PATH}` } })
      for (let k = 0; k < PAIRS; k++) {
        const i = rnd(COMMITS)
        const j = rnd(COMMITS)
        const a = shas[i]!
        const b = shas[j]!
        const want = git(repo, env, ['merge-base', a, b]) || null
        const got = await reader.mergeBase(a, b)
        tally.pairs++
        if (got !== want) return `mergeBase(c${i}, c${j}) packed=${packed}: got ${got}, git ${want}`
        const file = await reader.readAt(a, 'd/f')
        if (file === null || Buffer.from(file).toString() !== bodies[i]) return `readAt(c${i}, d/f) packed=${packed}: wrong bytes`
        if ((await reader.resolve(a)) !== a) return `resolve(c${i}) packed=${packed}`
      }
    }
    tally.asked += readFileSync(join(shim, 'log'), 'utf8').length / 2
    return null
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
}

export function gitreadProps(m: M): Record<string, Prop> {
  const tally: Tally = { pairs: 0, asked: 0 }
  return {
    // The reader agrees with git on every pair; noShrink keeps a failure from rebuilding repos.
    agreesWithGit: asyncProperty(noShrink(integer({ min: 0, max: 0x7fffffff })), async (seed) => {
      const diff = await differential(m, seed, tally)
      if (diff !== null) throw new Error(diff)
      return true
    }),
    // Non-vacuous: at least a tenth of the pairs is answered by the reader's own walk, and a tenth by git merge-base.
    nonVacuous: asyncProperty(noShrink(integer()), async () => tally.asked * 10 > tally.pairs && (tally.pairs - tally.asked) * 10 > tally.pairs),
  }
}
