// Shared by the run-contract tests of src/plan: a plan text, its hash worked out by hand, a throwaway repository.
import { expect } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseBlock, proofSetHash } from '../../../src/plan/block'
import { runGuard } from '../../../src/plan/guard'
import type { PlanContext, ProofClass, VerbName } from '../../../src/plan/types'
import { runVerb } from '../../../src/plan/verbs'
import { tempDir, testEnv } from '../../helpers'

export const SHA = 'a'.repeat(40)
export const SHA2 = 'b'.repeat(40)
export const PLAN = '.monows/plans/active/alpha.md'
export const CHECK = 'test -f app.txt'
export const REFUSAL = /^refused: [^:\n]+: [^;\n]+; next: (zstack-cli|git|chmod) [^\n]+\n$/

export const goal = (...more: string[]): string[] => [
  '- outcome: the shop takes orders',
  '- success_signal: an order appears in the list',
  '- requirements:',
  '  - R1: the app file exists | acceptance: `' + CHECK + '` | source: owner',
  ...more,
]
export const GOAL = goal()

/** The plan text under the block. Log and Validation are outside the hash. */
export const body = (lines: string[] = GOAL): string => ['# alpha', '', '## Goal', ...lines, '', '## Log', '', '## Validation', ''].join('\n')

export const latin1 = (text: string): string => Buffer.from(text, 'utf8').toString('latin1')

/**
 * The contract hash worked out from the spec's words, not by calling the code under test.
 * The file's own bytes, each Goal line with its newline, trailing blank lines dropped.
 */
export function wantHash(lines: string[] = GOAL, until = 'live', roles = 'owner client', encoding: 'utf8' | 'latin1' = 'utf8'): string {
  const text = 'until: ' + until + '\nroles: ' + roles + '\n' + lines.join('\n') + '\n'
  return createHash('sha256').update(Buffer.from(text, encoding)).digest('hex').slice(0, 12)
}

export const pHash = (classes: string, ...proofs: string[]): string => proofSetHash({ classes: classes.split(',') as ProofClass[], proofs })

/** A plan file from its block lines below the marker and its body. */
export const planText = (block: string[], under: string = body()): string => ['---', 'zhrn-plan: 1', ...block, '---', ''].join('\n') + under

/** One raw line directly above the closing delimiter: what a hand edit does, no verb involved. */
export function withLine(text: string, ...lines: string[]): string {
  const parsed = parseBlock(text)
  if (!parsed.ok) throw new Error(parsed.field + ': ' + parsed.rule)
  const close = parsed.end - '---\n'.length
  return text.slice(0, close) + lines.map((line) => line + '\n').join('') + text.slice(close)
}

export interface Result {
  code: number
  out: string
  err: string
}

export function expectRefusal(result: Result, field?: string): void {
  expect(result.err).toMatch(REFUSAL)
  expect(Buffer.byteLength(result.err)).toBeLessThanOrEqual(160)
  if (field !== undefined) expect(result.err).toContain(field)
  expect(result.code).toBe(1)
}

export interface Repo {
  dir: string
  git(...args: string[]): string
  /** Writes and stages; a Buffer goes in byte for byte. */
  put(path: string, text: string | Buffer): void
  read(path?: string): string
  commit(message?: string): string
  verb(verb: string, ...args: string[]): Promise<Result>
  guard(...args: string[]): Promise<Result>
}

/** A real throwaway repository, so no test depends on the name of a git seam. */
export function repo(): Repo {
  const dir = tempDir('zstack-cli-contract-')
  const env = testEnv({ HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' })
  const git = (...args: string[]): string => {
    const result = Bun.spawnSync(['git', ...args], { cwd: dir, env, stdout: 'pipe', stderr: 'pipe' })
    if (result.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + result.stderr.toString())
    return result.stdout.toString().trim()
  }
  const capture = async (run: (ctx: PlanContext) => Promise<number>): Promise<Result> => {
    let out = ''
    let err = ''
    const code = await run({ cwd: dir, env, stdout: (t) => (out += t), stderr: (t) => (err += t) })
    return { code, out, err }
  }
  const put = (path: string, text: string | Buffer): void => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
    git('add', path)
  }
  const commit = (message = 'chore: step'): string => {
    git('add', '-A')
    git('commit', '-q', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q', '-b', 'master')
  put('app.txt', 'v1\n')
  commit('chore: init')
  git('update-ref', 'refs/remotes/origin/master', 'HEAD')
  return {
    dir,
    git,
    put,
    commit,
    read: (path = PLAN) => readFileSync(join(dir, path), 'latin1'),
    verb: (verb, ...args) => capture((ctx) => runVerb(verb as VerbName, args, ctx)),
    guard: (...args) => capture((ctx) => runGuard(args.length === 0 ? ['--staged'] : args, ctx)),
  }
}

/** A run whose one phase is gated, committed. seen: the commit the approvals are to name. */
export function gated(until = 'live'): { r: Repo; seen: string } {
  const r = repo()
  const base = r.git('rev-parse', 'HEAD')
  r.put(PLAN, planText([
    'lane: normal', 'base: ' + base + ' rc=0', 'until: ' + until, 'roles: owner client', 'phase: build',
    'a: goal 1 yes owner ' + base + ' ' + wantHash(undefined, until),
    'p: build 1 output,unit\t' + CHECK,
    'v: build 1 APPROVED gate same-session m ' + base + ' ' + pHash('output,unit', CHECK),
  ]))
  return { r, seen: r.commit() }
}
