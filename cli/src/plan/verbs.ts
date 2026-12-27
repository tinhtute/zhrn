// The `zhrn plan` verbs (plan zhrn-plan-state, block-verbs/T3; R5, R6, R15).
//
//   new <slug> --lane L [--phase P [--after a,b] --classes C --proof CMD... [--phase ...]]
//     without a --phase: a draft. With them on a draft, once: the lane may be left out
//   lock --until U --decides R --accepts R --by R [--confirm HASH]
//   answer goal yes|no --by R [--confirm HASH] | answer deploy|accept yes|no --by R --sha SHA
//   answer live --sha SHA --version-cmd CMD -- <check>
//   may-deploy --sha SHA [--onto REF] [--version-cmd CMD] [--start]
//   next | status
//   gate <phase> --verdict V --mode M --judge J --judge-model ID [--sha SHA]
//   amend <phase> --classes C --proof CMD...
//   close | block <phase> | unblock <phase>
//   abandon --reason TEXT
//   baseline [--list] [-- <cmd>...]
//   every verb but new takes --plan <slug>, needed only when >1 plan is active
//
// After `new` and `lock`, each writing verb appends exactly one block line through one
// atomic rename (block.ts appendRecord, then write tmp + rename); a live recheck does so
// twice, and may-deploy only with --start. The body is read only for a plan with a contract, and carried over as bytes. `gate` never runs proofs: the
// guard re-runs them (Q7). `migrate` lives in its own module and reaches
// runVerb through the deps seam (VerbDeps.migrate).

import { accessSync, closeSync, constants, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import { constants as osConstants } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { activePhase, appendToLog, baseFromLog, baselineEntry, gateCommands, hasLog, logInsertion, secondLogLine } from './baseline'
import {
  appendRecord,
  afterCycle,
  BlockFormatError,
  isPhaseName,
  endLine,
  lastVLine,
  nextSeq,
  proofSetHash,
  serializeBlock,
} from './block'
import { answerProblem, changedPathsArgs, closeProblem, goalProblem, missingAcceptance, oneGoal } from './contract'
import { createGitReader } from './gitread'
import { lowersLane, MigrateError, noHistory, oldLane, planMigration } from './migrate'
import { approvable, changedSinceApproval, changedSinceGate, contractHash, lastAnswer, mayAnswer, phaseDone, phaseStates, readPlan, sinceDeploy, type PhaseState, type Plan } from './model'
import { askCommand, formatRefusal, plain, planFlag, REFUSALS, refuse } from './refuse'
import { findRoot, listActive, planPath, selectPlan, SLUG_RE, takePlanFlag } from './select'
import {
  ASKS,
  END_WORD,
  EXIT,
  FULL_SHA,
  JUDGES,
  LANES,
  MODES,
  PLAN_VERBS,
  PROOF_CLASSES,
  UNTIL,
  WRITING_VERBS,
  type AnswerLine,
  type Ask,
  type Base,
  type Block,
  type BlockError,
  type BlockRecord,
  type Contract,
  type Judge,
  type Lane,
  type Mode,
  type Phase,
  type PlanContext,
  type ProofClass,
  type ProofSet,
  type Refusal,
  type Verdict,
  type VerbName,
} from './types'

/** may-deploy: the running version is already that commit, so nothing is deployed and the live check runs. */
export const ALREADY_RUNNING = 4

/** Side effects a verb needs beyond the plan file; tests inject fakes. */
export interface VerbDeps {
  /** HEAD as 40 or 64 lowercase hex, or null when it does not resolve. */
  resolveHead(root: string): Promise<string | null>
  /** Runs one proof command in root; resolves its exit code. */
  runProof(cmd: string, root: string, env: Record<string, string | undefined>): Promise<number>
  /** Seam for migrate.ts (planMigration): the migrated text and what it skipped; a test may leave it unset. */
  migrate?: (text: string) => { text: string; issues: string[] }
  /** How long a writer waits for the plan lock before refusing (default LOCK_WAIT_MS). */
  lockWaitMs?: number
  /** Runs one baseline command in root, its output passed to out; resolves its exit code (default runBaselineCommand). */
  runBaseline?: (cmd: string, root: string, env: Record<string, string | undefined>, out: (text: string) => void) => Promise<number>
  /** The paths that differ between two commits, both sides of a rename; null when git cannot resolve one (default gitChangedPaths). */
  changedPaths?: (root: string, from: string, to: string) => string[] | null
  /** Whether ref is an ancestor of sha; null when git cannot resolve one (default gitIsAncestor). */
  isAncestor?: (root: string, ref: string, sha: string) => boolean | null
  /** Runs a version command in root; resolves its exit code and stdout (default runVersionCommand). */
  runVersion?: (cmd: string, root: string, env: Record<string, string | undefined>) => Promise<{ code: number; out: string }>
}

function gitChangedPaths(root: string, from: string, to: string): string[] | null {
  const r = Bun.spawnSync(['git', ...changedPathsArgs(from, to)], { cwd: root, stdout: 'pipe', stderr: 'ignore' })
  return r.exitCode === 0 ? r.stdout.toString('latin1').split('\0').filter((path) => path !== '') : null
}

function gitIsAncestor(root: string, ref: string, sha: string): boolean | null {
  const r = Bun.spawnSync(['git', 'merge-base', '--is-ancestor', `${ref}^{commit}`, `${sha}^{commit}`], { cwd: root, stdout: 'ignore', stderr: 'ignore' })
  return r.exitCode === 0 ? true : r.exitCode === 1 ? false : null
}

async function runVersionCommand(cmd: string, root: string, env: Record<string, string | undefined>): Promise<{ code: number; out: string }> {
  const child = Bun.spawn(['sh', '-c', cmd], { cwd: root, env, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' })
  const out = await new Response(child.stdout).text()
  return { code: await child.exited, out }
}

export const defaultDeps: VerbDeps = {
  async resolveHead(root) {
    // In-process on the allowlisted layout, git CLI otherwise (gitread.ts, R10).
    const sha = await createGitReader(root).resolve('HEAD')
    return sha !== null && FULL_SHA.test(sha) ? sha : null
  },
  async runProof(cmd, root, env) {
    const p = Bun.spawn(['sh', '-c', cmd], { cwd: root, env, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' })
    return Math.min(await p.exited, 255)
  },
  migrate: planMigration,
}

const GATE_VERDICTS = ['APPROVED', 'APPROVE_WITH_REQUESTS', 'REQUEST_CHANGES'] as const satisfies readonly Verdict[]

class Usage extends Error {}

/** A refusal thrown from inside a verb; runVerbWith prints it and exits EXIT.REFUSED. */
class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.rule)
  }
}

function usage(ctx: PlanContext, message: string): number {
  ctx.stderr(`usage: ${message}\n`)
  return EXIT.USAGE
}

function oneOf<T extends string>(values: readonly T[], value: string | undefined, flag: string): T {
  if (value === undefined || !(values as readonly string[]).includes(value)) throw new Usage(`${flag} must be one of ${values.join('|')}`)
  return value as T
}

function parseClasses(value: string): ProofClass[] {
  const given = value.split(',')
  for (const c of given) oneOf(PROOF_CLASSES, c, '--classes')
  return PROOF_CLASSES.filter((c) => given.includes(c))
}

/** Flags with one value each; a flag may repeat only when listed in repeatable. */
function parseFlags(args: string[], allowed: string[], repeatable: string[] = []): { positional: string[]; flags: Map<string, string[]> } {
  const positional: string[] = []
  const flags = new Map<string, string[]>()
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string
    if (!a.startsWith('--')) {
      positional.push(a)
      continue
    }
    if (!allowed.includes(a)) throw new Usage(`unknown flag ${a}`)
    const v = args[++i]
    if (v === undefined) throw new Usage(`${a} needs a value`)
    const list = flags.get(a) ?? []
    if (list.length > 0 && !repeatable.includes(a)) throw new Usage(`${a} given twice`)
    list.push(v)
    flags.set(a, list)
  }
  return { positional, flags }
}

function one(flags: Map<string, string[]>, flag: string): string {
  const v = flags.get(flag)?.[0]
  if (v === undefined) throw new Usage(`${flag} is required`)
  return v
}

// ── Block state ─────────────────────────────────────────────────────────────

export function isBlocked(block: Block, phase: string): boolean {
  return lastVLine(block, phase)?.verdict === 'BLOCKED'
}

/** The phase's effective v line satisfies the lane's close rule (Q16, V-b); assumes phaseDone. */
export function laneOk(block: Block, phase: string): boolean {
  const v = lastVLine(block, phase)
  if (v === null) return false
  if (block.lane === 'high-risk') return v.mode === 'full' && v.judge === 'independent'
  if (block.lane === 'normal') return v.mode === 'gate' || v.mode === 'full'
  return true
}

/** The default gate a lane needs at close (Q16). */
function laneGate(lane: Lane): string {
  return lane === 'high-risk' ? '--mode full --judge independent' : '--mode gate --judge same-session'
}

/** The changed path that makes the guard judge the plan as high-risk, or null. Loaded only when the answer matters: the guard is a large module. */
const raisedBy = async (ctx: PlanContext): Promise<string | null> => (await import('./guard')).laneRaisedBy(ctx)

/** The phases that still keep the plan from closing. */
function openPhases(block: Block): Phase[] {
  return block.phases.filter((ph) => !phaseDone(block, ph.name) || !laneOk(block, ph.name))
}

/** Why a phase that can run now is not done. */
function readyWord(block: Block, phase: string): string {
  const v = lastVLine(block, phase)
  return phaseDone(block, phase) ? 'lane' : v !== null && approvable(v.verdict) ? 'stale' : v === null || v.verdict === 'UNBLOCKED' ? 'open' : 'changes'
}

/** One line, at most 40 tokens (R3): the phases that can run now, and the next valid command. */
export function nextLine(block: Block, p: string, lane = block.lane): string {
  const end = endLine(block)
  if (end !== null) return `${END_WORD[end.kind]} ${end.sha.slice(0, 7)}; next: none\n`
  const open = openPhases(block)
  if (open.length === 0) return `all phases done; next: zhrn plan close${p}\n`
  const waitsForNothing = open.filter((ph) => ph.after.every((d) => phaseDone(block, d)))
  const ready = waitsForNothing.filter((ph) => !isBlocked(block, ph.name))
  if (ready.length === 0) {
    const { name } = waitsForNothing[0] as Phase
    return `${name} BLOCKED; next: zhrn plan unblock ${name}${p}\n`
  }
  const words = ready.map((ph) => `${ph.name} ${readyWord(block, ph.name)}`)
  const next = `; next: zhrn plan gate ${(ready[0] as Phase).name} --verdict APPROVED ${laneGate(lane)} --judge-model <id>${p}\n`
  // As many phases as fit, then how many are left out; status has the full list.
  for (let n = words.length; n > 0; n--) {
    const line = [...words.slice(0, n), ...(n < words.length ? [`+${words.length - n} more`] : [])].join(', ') + next
    if (line.length <= 160) return line
  }
  return words[0] + next
}

// ── Contract state ──────────────────────────────────────────────────────────

const approved = (plan: Plan, ask: Ask): boolean => answerProblem(plan, ask) === null

/** next for any plan. The body is read only when the plan has a contract. */
function planNext(plan: Loaded, lane: Lane): string {
  const { block, slug, p } = plan
  const { contract } = block
  if (endLine(block) !== null) return nextLine(block, p)
  if (contract !== null && !approved(plan, 'goal')) return `goal not confirmed; next: ${askCommand('goal', contract.decides, p)}\n`
  if (block.phases.length === 0) {
    return contract === null
      ? `draft; next: zhrn plan lock --until live --decides <role> --accepts <role> --by <role>${p}\n`
      : `locked; next: zhrn plan new ${slug} --phase <name> --classes unit --proof <cmd>\n`
  }
  if (contract?.until !== 'live' || openPhases(block).length > 0) return nextLine(block, p, lane)
  const used = sinceDeploy(block)
  if (used?.answer === 'no') return `live no; next: ${askCommand('deploy', contract.decides, p)}\n`
  const ask = !approved(plan, 'deploy') ? 'deploy' : !approved(plan, 'accept') ? 'accept' : null
  if (ask !== null) return `waiting for deploy and accept; next: ${askCommand(ask, ask === 'deploy' ? contract.decides : contract.accepts, p)}\n`
  if (used?.ask !== 'live' || !approved(plan, 'live')) return `waiting for live; next: zhrn plan may-deploy --sha <sha> --version-cmd <cmd> --start${p}\n`
  return nextLine(block, p)
}

function statusText(plan: Loaded): string {
  const { block, slug } = plan
  const out = [`plan ${slug} lane ${block.lane} base ${block.base ? `${block.base.sha.slice(0, 7)} rc=${block.base.rc}` : '-'}`]
  for (const { name, after, set, last, status } of phaseStates(block)) {
    const state = status === 'open' || status === 'changes' ? (last?.verdict ?? 'open') : status
    out.push(`${name} ${state} p${set?.seq ?? 0} v${last?.seq ?? 0}${after.length > 0 ? ` after ${after.join(',')}` : ''}`)
  }
  if (block.contract !== null) {
    const { until, decides, accepts } = block.contract
    out.push(`until ${until} decides ${decides} accepts ${accepts}`)
    for (const ask of ASKS) {
      const last = lastAnswer(block, ask)
      if (last !== null) out.push(`${ask} ${last.answer} ${last.by} ${last.sha.slice(0, 7)}${last.answer === 'yes' && !approved(plan, ask) ? ' (not current)' : ''}`)
    }
  }
  const end = endLine(block)
  if (end !== null) out.push(`${END_WORD[end.kind]} ${end.sha.slice(0, 7)}${end.kind === 'abandon' ? `: ${end.reason}` : ''}`)
  return `${out.join('\n')}\n`
}

// ── File ────────────────────────────────────────────────────────────────────

/**
 * One write: tmp file in the same directory, then rename over the plan. Plans
 * are read and written as latin1 so every body byte (UTF-8 included) survives.
 */
export function atomicWrite(path: string, text: string | Buffer): void {
  const tmp = join(dirname(path), `.${basename(path)}.zhrn-${process.pid}.tmp`)
  try {
    writeFileSync(tmp, typeof text === 'string' ? Buffer.from(text, 'latin1') : text)
    renameSync(tmp, path)
  } catch (error) {
    try {
      unlinkSync(tmp)
    } catch {}
    throw error
  }
}

interface Selected {
  root: string
  slug: string
  path: string
  p: string
}

interface Loaded extends Selected, Plan {
  text: string
}

type Select = { ok: true; sel: Selected; rest: string[] } | { ok: false; code: number }

function select(args: string[], ctx: PlanContext): Select {
  const flag = takePlanFlag(args)
  if (!flag.ok) return { ok: false, code: usage(ctx, flag.usage) }
  const root = findRoot(ctx.cwd)
  if (root === null) {
    ctx.stderr('error: not inside a git repository\n')
    return { ok: false, code: EXIT.INTERNAL }
  }
  const sel = selectPlan(listActive(root), flag.plan)
  if (!sel.ok) return { ok: false, code: refuse(ctx, sel.refusal) }
  const p = planFlag(sel.flagNeeded || flag.plan !== null ? sel.slug : null)
  return { ok: true, sel: { root, slug: sel.slug, path: planPath(root, sel.slug), p }, rest: flag.rest }
}

/** A path as the shell running the printed next sees it: relative to the verb's cwd (N1). */
function fromCwd(ctx: PlanContext, path: string): string {
  return relative(ctx.cwd, path) || '.'
}

/** The refusal for a plan whose block cannot be read. */
function unreadable(sel: Selected, ctx: PlanContext, error: BlockError): Refusal {
  switch (error.reason) {
    case 'absent':
      return REFUSALS.blockAbsent(sel.p)
    case 'malformed':
      return REFUSALS.blockMalformed(error.field, error.line, error.rule, fromCwd(ctx, sel.path))
    case 'unsupported':
      return REFUSALS.blockUnsupported(error.field, error.line, error.rule)
  }
}

function read(sel: Selected, ctx: PlanContext): Loaded {
  const text = readFileSync(sel.path, 'latin1')
  const read = readPlan(text)
  if (!read.ok) throw new Refused(unreadable(sel, ctx, read))
  return { ...sel, ...read.plan, text }
}

// ── Lock ────────────────────────────────────────────────────────────────────
//
// Writers read, change and rename the plan; two at once would each rename over
// the other's line. One O_EXCL lock file next to the plan, held from the read
// to the rename, serialises them. It is a dotfile without .md (never a plan
// for listActive) and lives only while a verb runs. It holds the writer's pid,
// so a lock left by a killed process is taken over.

export const LOCK_WAIT_MS = 2000
/**
 * A lock not rewritten for this long is abandoned whatever its pid says: a writer
 * holds it only to read, append one line and rename (well under a second), and
 * a pid can be reused by an unrelated live process, so a live pid alone never
 * keeps a lock forever (N3).
 */
export const LOCK_STALE_MS = 30_000
/** A takeover guard left by a killed waiter expires after this long. */
const GUARD_STALE_MS = 10_000

export function lockPath(path: string): string {
  return join(dirname(path), `.${basename(path)}.lock`)
}

/** The lock's writer is gone: the file is older than LOCK_STALE_MS, or its pid is dead. */
function lockAbandoned(lock: string): boolean {
  let text: string
  try {
    text = readFileSync(lock, 'latin1')
    if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) return true
  } catch {
    return false // released meanwhile: just try again
  }
  const pid = Number(text.trim())
  if (!Number.isInteger(pid) || pid <= 0) return false // still being written, or junk: wait for it to go stale
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as { code?: string }).code === 'ESRCH'
  }
}

/**
 * Removes an abandoned lock under a second O_EXCL file, re-checking inside it,
 * so two waiters that both saw the dead pid cannot remove each other's fresh lock.
 * False when another waiter holds the guard: the caller waits before trying again.
 */
function takeOver(lock: string): boolean {
  const guard = `${lock}.takeover`
  let fd: number
  try {
    fd = openSync(guard, 'wx')
  } catch (error) {
    if ((error as { code?: string }).code !== 'EEXIST') throw error
    // Another waiter is taking over; a guard left by a killed one expires.
    try {
      if (Date.now() - statSync(guard).mtimeMs > GUARD_STALE_MS) {
        unlinkSync(guard)
        return true
      }
    } catch {}
    return false
  }
  try {
    closeSync(fd)
    if (lockAbandoned(lock)) unlinkSync(lock)
  } catch (error) {
    // A lock that would not go away is no progress: wait like any waiter.
    if ((error as { code?: string }).code !== 'ENOENT') return false
  } finally {
    try {
      unlinkSync(guard)
    } catch {}
  }
  return true
}

/** Takes the plan's lock, waiting up to waitMs; resolves its release, or null when another writer kept it. */
async function acquireLock(path: string, waitMs: number): Promise<(() => void) | null> {
  const lock = lockPath(path)
  const deadline = Date.now() + waitMs
  for (;;) {
    try {
      const fd = openSync(lock, 'wx')
      try {
        writeSync(fd, `${process.pid}\n`)
      } finally {
        closeSync(fd)
      }
      return () => {
        try {
          unlinkSync(lock)
        } catch {}
      }
    } catch (error) {
      if ((error as { code?: string }).code !== 'EEXIST') throw error
    }
    // After a takeover try again at once, unless another waiter's guard stopped it:
    // then wait like any waiter, so the deadline holds (N4).
    if (lockAbandoned(lock) && takeOver(lock)) continue
    if (Date.now() >= deadline) return null
    await Bun.sleep(2 + Math.random() * 8)
  }
}

const UNWRITABLE = ['EACCES', 'EPERM', 'EROFS']

/** The closest directory on path's way up that exists: the one mkdir needs to write in. */
function nearestDir(path: string): string {
  let dir = path
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir)
  return dir
}

/**
 * Runs fn; a permission error it meets on the plan or its directory is thrown as
 * a refusal (PS2, R6). The target is the plan when the plan is read-only, else
 * the nearest existing directory on its path, so chmod names a file that exists (N2).
 */
async function writing<T>(sel: Selected, ctx: PlanContext, fn: () => Promise<T> | T): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    const { code, path } = error as { code?: string; path?: string }
    if (code === undefined || !UNWRITABLE.includes(code)) throw error
    const target = path === sel.path ? sel.path : nearestDir(dirname(sel.path))
    throw new Refused(REFUSALS.planUnwritable(code, fromCwd(ctx, target)))
  }
}

/** Throws the permission error a write would meet: the plan, or the directory it would be created in. */
function checkWritable(path: string): void {
  if (existsSync(path)) accessSync(path, constants.W_OK)
  const dir = nearestDir(dirname(path))
  try {
    accessSync(dir, constants.W_OK)
  } catch (error) {
    ;(error as { path?: string }).path = dir
    throw error
  }
}

/**
 * Runs fn holding the plan's lock; refuses when the lock stays taken or the plan cannot be written.
 * argv: the verb and its arguments as invoked, for the planLocked retry next.
 */
function locked(sel: Selected, ctx: PlanContext, deps: VerbDeps, argv: [string, string[]], fn: () => Promise<number> | number): Promise<number> {
  return writing(sel, ctx, async () => {
    const release = await acquireLock(sel.path, deps.lockWaitMs ?? LOCK_WAIT_MS)
    if (release === null) throw new Refused(REFUSALS.planLocked(fromCwd(ctx, lockPath(sel.path)), LOCK_STALE_MS / 1000, ...argv))
    try {
      // A read-only plan would still be replaced by the rename; honour its mode.
      if (existsSync(sel.path)) accessSync(sel.path, constants.W_OK)
      return await fn()
    } finally {
      release()
    }
  })
}

function append(plan: Loaded, record: BlockRecord): number {
  atomicWrite(plan.path, appendRecord(plan.text, plan.end, record))
  return EXIT.OK
}

function phaseOf(plan: Loaded, name: string | undefined, verb: string): PhaseState {
  if (name === undefined) throw new Usage(`zhrn plan ${verb} <phase>`)
  refuseNoPhases(plan)
  const phase = plan.phase(name)
  if (phase === null) throw new Refused(REFUSALS.unknownPhase(name, plan.block.phases.map((ph) => ph.name), plan.p))
  return phase
}

/** Refuses a draft and a locked plan whose phases are not in yet. */
function refuseNoPhases({ block, p }: Loaded): void {
  if (block.phases.length === 0) throw new Refused(REFUSALS.closeEarly('the plan has no phases', p))
}

/** Refuses a plan text that leaves out an acceptance command of its Goal (R4). */
function refuseMissingAcceptance(text: string, retry: string): void {
  const read = readPlan(text)
  if (!read.ok) throw new BlockFormatError(read.field, read.rule)
  const missing = missingAcceptance(read.plan)
  if (missing !== null) throw new Refused(REFUSALS.noAcceptance(missing.id, retry))
}

/** Refuses a closed or abandoned plan. */
function refuseEnded(block: Block, p: string): void {
  const end = endLine(block)
  if (end !== null) throw new Refused(REFUSALS.ended(end, p))
}

/** The commit a line records: the one given, else HEAD, in the object format of the plan's base. */
async function commitId(plan: Loaded, deps: VerbDeps, verb: string, given?: string): Promise<string> {
  const sha = given ?? (await deps.resolveHead(plan.root))
  if (sha === null) throw new Refused(REFUSALS.headUnresolved())
  if (plan.block.base !== null && sha.length !== plan.block.base.sha.length) throw new Usage(`${verb} commit id must match the plan base object format`)
  return sha
}

// ── Verbs ───────────────────────────────────────────────────────────────────

async function verbNew(args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const slug = args[0]
  if (slug === undefined || slug.startsWith('--')) throw new Usage('zhrn plan new <slug> --lane <lane> [--phase <name> --classes <c> --proof <cmd>]')
  if (!SLUG_RE.test(slug)) throw new Usage(`${slug}: not a slug`)
  let lane: Lane | null = null
  const phases: Phase[] = []
  const sets: { classes: ProofClass[] | null; proofs: string[] }[] = []
  for (let i = 1; i < args.length; i++) {
    const flag = args[i] as string
    const value = args[++i]
    if (value === undefined) throw new Usage(`${flag} needs a value`)
    const cur = sets[sets.length - 1]
    const ph = phases[phases.length - 1]
    if (flag === '--lane') {
      if (lane !== null) throw new Usage('--lane given twice')
      lane = oneOf(LANES, value, '--lane')
    } else if (flag === '--phase') {
      phases.push({ name: value, after: [] })
      sets.push({ classes: null, proofs: [] })
    } else if (ph === undefined || cur === undefined) {
      throw new Usage(`${flag} must follow a --phase`)
    } else if (flag === '--after') {
      ph.after = value.split(',')
    } else if (flag === '--classes') {
      cur.classes = parseClasses(value)
    } else if (flag === '--proof') {
      cur.proofs.push(value)
    } else {
      throw new Usage(`unknown flag ${flag}`)
    }
  }
  const root = findRoot(ctx.cwd)
  const path = root === null ? null : planPath(root, slug)
  const target: Selected | null = root === null || path === null ? null : { root, slug, path, p: '' }
  const keepsLane = (old: string, next = `zhrn plan new ${slug} --lane ${oldLane(old)}`): void => {
    if (lane !== null && lowersLane(old, lane)) throw new Refused(REFUSALS.laneLowered(oldLane(old) as Lane, next))
  }
  /** The plan these phases go into: one with a block and no phases yet, or null when there is no block. */
  const draft = (): Loaded | null => {
    if (target === null || !existsSync(target.path)) return null
    const text = readFileSync(target.path, 'latin1')
    const existing = readPlan(text)
    if (!existing.ok) {
      if (existing.reason === 'absent') {
        keepsLane(text)
        return null
      }
      throw new Refused(existing.reason === 'malformed' ? REFUSALS.planExists(slug) : unreadable(target, ctx, existing))
    }
    const { block } = existing.plan
    if (phases.length === 0 || block.phases.length > 0 || endLine(block) !== null) throw new Refused(REFUSALS.planExists(slug))
    if (block.contract !== null && lane !== null && lane !== block.lane) throw new Refused(REFUSALS.laneLocked(block.lane, planFlag(slug)))
    keepsLane(text.slice(existing.plan.end), `zhrn plan next${planFlag(slug)}`)
    return { ...target, ...existing.plan, text }
  }
  if (lane === null && (phases.length === 0 || draft() === null)) throw new Usage('--lane is required')
  const retry = (ph: string): string => `zhrn plan new ${slug} ... --phase ${ph} --classes unit --proof <cmd>`
  const names = phases.map((ph) => ph.name)
  for (const [i, ph] of phases.entries()) {
    const set = sets[i] as { classes: ProofClass[] | null; proofs: string[] }
    if (set.proofs.length === 0) return refuse(ctx, REFUSALS.noProofs(ph.name, retry(ph.name)))
    if (set.classes === null) return refuse(ctx, REFUSALS.noClasses(ph.name, retry(ph.name)))
    const dep = ph.after.find((d) => !names.includes(d))
    if (dep !== undefined) return refuse(ctx, REFUSALS.afterUnknown(ph.name, dep, `zhrn plan new ${slug} ... --phase ${dep} ...`))
  }

  // Every value is checked before anything runs: names, after: graph, then the whole block on a placeholder base.
  for (const ph of phases) if (!isPhaseName(ph.name)) throw new BlockFormatError('phase', 'must match [a-z0-9][a-z0-9-]*')
  const cycle = afterCycle(phases)
  if (cycle !== null) return refuse(ctx, REFUSALS.afterCycle(cycle, retry(cycle)))
  const records: ProofSet[] = phases.map((ph, i) => {
    const set = sets[i] as { classes: ProofClass[]; proofs: string[] }
    return { kind: 'p', phase: ph.name, seq: 1, classes: set.classes, proofs: set.proofs }
  })
  /** The whole plan: a draft keeps its contract, answers and body; a block-less plan its bytes; else the body is "# <slug>". */
  const planText = (base: Base | null): string => {
    const old = draft()
    const block: Block = { version: 1, lane: lane ?? (old as Loaded).block.lane, base, contract: old?.block.contract ?? null, phases, records: [...(old?.block.records ?? []), ...records] }
    const body = old !== null ? old.text.slice(old.end) : path !== null && existsSync(path) ? readFileSync(path, 'latin1') : `# ${slug}\n`
    return serializeBlock(block) + body
  }
  const first = planText(phases.length === 0 ? null : { sha: '0'.repeat(40), rc: 0 }) // throws BlockFormatError
  if (phases.length > 0) refuseMissingAcceptance(first, retry(names[0] as string))

  if (root === null || path === null || target === null) throw new Error('not inside a git repository')
  // Write access is checked before HEAD is resolved or a proof runs (N5).
  await writing(target, ctx, () => checkWritable(path))
  const save = async (base: Base | null, said: string): Promise<number> => {
    await writing(target, ctx, () => mkdirSync(dirname(path), { recursive: true }))
    // The proofs ran unlocked; the plan is read again under the lock, right before the write.
    return locked(target, ctx, deps, ['new', args], () => {
      const text = planText(base)
      if (base !== null) refuseMissingAcceptance(text, retry(names[0] as string))
      atomicWrite(path, text)
      ctx.stdout(said)
      return EXIT.OK
    })
  }
  if (phases.length === 0) return save(null, `draft: ${slug}\n`)
  const head = await deps.resolveHead(root)
  if (head === null) return refuse(ctx, REFUSALS.headUnresolved())
  let rc = 0
  for (const set of sets) for (const cmd of set.proofs) rc = Math.max(rc, await deps.runProof(cmd, root, ctx.env))
  return save({ sha: head, rc }, `base: ${head.slice(0, 7)} rc=${rc}\n`)
}

async function verbGate(plan: Loaded, rest: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const { positional, flags } = parseFlags(rest, ['--verdict', '--mode', '--judge', '--judge-model', '--sha'])
  if (positional.length > 1) throw new Usage('zhrn plan gate takes one phase')
  const verdict = oneOf(GATE_VERDICTS, flags.get('--verdict')?.[0], '--verdict')
  const mode: Mode = oneOf(MODES, flags.get('--mode')?.[0], '--mode')
  const judge: Judge = oneOf(JUDGES, flags.get('--judge')?.[0], '--judge')
  const judgeModel = one(flags, '--judge-model')
  const shaArg = flags.get('--sha')?.[0]
  if (shaArg !== undefined && !FULL_SHA.test(shaArg)) throw new Usage('--sha must be 40 or 64 lowercase hex characters')
  const { block, p } = plan
  refuseEnded(block, p)
  const { name: phase, after, set, status } = phaseOf(plan, positional[0], 'gate')
  if (block.base === null) return refuse(ctx, REFUSALS.noBase(p))
  if (status === 'blocked') return refuse(ctx, REFUSALS.phaseBlocked(phase, p))
  // The guard refuses these three for good (H3, R3, and R6, which raises the lane by path), and a pushed line cannot be taken back.
  if (judge === 'same-session' && (mode === 'full' || block.lane === 'high-risk')) return refuse(ctx, REFUSALS.ownJudge(mode === 'full' ? 'mode full' : 'lane high-risk', p))
  const raised = judge === 'same-session' ? await raisedBy(ctx) : null
  if (raised !== null) return refuse(ctx, REFUSALS.raisedLane(raised, p))
  const dep = after.find((d) => !phaseDone(block, d))
  if (dep !== undefined) return refuse(ctx, REFUSALS.afterNotApproved(phase, dep, p))
  if (set === null) return refuse(ctx, REFUSALS.noProofs(phase, `zhrn plan amend ${phase} --classes unit --proof <cmd>${p}`))
  const judgedSha = await commitId(plan, deps, 'gate', shaArg)
  const code = append(plan, { kind: 'v', phase, seq: nextSeq(block, 'v', phase), verdict, mode, judge, judgeModel, judgedSha, proofHash: proofSetHash(set) })
  const checked = code === EXIT.OK ? olderCheck(plan.root, judgeModel) : null
  if (checked !== null) ctx.stderr(`note: the agent instructions were last checked on ${checked}, ${judgeModel} is newer; audit them, then update checkedOn in models.json\n`)
  return code
}

/** The model of the same family in models.json's checkedOn when judge names a newer version of it, else null: a reminder, so any doubt is silence. */
function olderCheck(root: string, judge: string): string | null {
  const parse = (id: unknown): [string, number] | null => {
    const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(String(id))
    return m === null ? null : [m[1] ?? '', Number(m[2]) * 100 + Number(m[3] ?? 0)]
  }
  const now = parse(judge)
  if (now === null) return null
  try {
    const id: unknown = JSON.parse(readFileSync(join(root, 'models.json'), 'utf8')).checkedOn[now[0]]
    const then = parse(id)
    return then !== null && then[0] === now[0] && then[1] < now[1] ? String(id) : null
  } catch {
    return null
  }
}

function verbAmend(plan: Loaded, rest: string[], ctx: PlanContext): number {
  const { positional, flags } = parseFlags(rest, ['--classes', '--proof'], ['--proof'])
  if (positional.length > 1) throw new Usage('zhrn plan amend takes one phase')
  const classes = parseClasses(one(flags, '--classes'))
  const proofs = flags.get('--proof') ?? []
  const { block, p } = plan
  refuseEnded(block, p)
  const { name: phase, set: current } = phaseOf(plan, positional[0], 'amend')
  if (proofs.length === 0) return refuse(ctx, REFUSALS.noProofs(phase, `zhrn plan amend ${phase} --classes ${classes.join(',')} --proof <cmd>${p}`))
  const set: ProofSet = { kind: 'p', phase, seq: nextSeq(block, 'p', phase), classes, proofs }
  if (current !== null && proofSetHash(current) === proofSetHash(set)) return refuse(ctx, REFUSALS.sameProofs(phase, p))
  if (block.contract !== null) refuseMissingAcceptance(appendRecord(plan.text, plan.end, set), `zhrn plan amend ${phase} --classes <c> --proof <cmd>${p}`)
  return append(plan, set)
}

/** Refuses while a phase is not judged on its current proofs, in the way its lane asks. */
function refuseUnjudged(plan: Loaded): void {
  const { block, p } = plan
  refuseNoPhases(plan)
  for (const { name, status } of plan.phases()) {
    if (status === 'stale') throw new Refused(REFUSALS.staleApproval(name, p))
    if (status !== 'done') throw new Refused(REFUSALS.notApproved(name, p))
    if (!laneOk(block, name)) throw new Refused(block.lane === 'high-risk' ? REFUSALS.highRiskClose(name, p) : REFUSALS.normalCloseMode(name, p))
  }
}

async function verbClose(plan: Loaded, rest: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  if (rest.length > 0) throw new Usage('zhrn plan close takes no arguments besides --plan')
  const { block, p } = plan
  refuseEnded(block, p)
  refuseUnjudged(plan)
  const missing = missingAcceptance(plan)
  if (missing !== null) return refuse(ctx, REFUSALS.noAcceptance(missing.id, `zhrn plan amend <phase> --classes <c> --proof <cmd>${p}`))
  const problem = closeProblem(plan, plan.slug, diffOf(plan.root, deps))
  if (problem !== null) return refuse(ctx, REFUSALS.closeEarly(problem, p))
  return append(plan, { kind: 'close', sha: await commitId(plan, deps, 'close') })
}

/** Ends a plan the owner dropped. No phase is checked: the state it stops in is the record. */
async function verbAbandon(plan: Loaded, rest: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const { positional, flags } = parseFlags(rest, ['--reason'])
  if (positional.length > 0) throw new Usage("zhrn plan abandon takes --reason '<text>' and no phase")
  const reason = one(flags, '--reason')
  if (!/^[\x20-\x7e]+$/.test(reason) || reason !== reason.trim()) throw new Usage('--reason must be one line of printable ASCII, not empty, with no space at either end')
  refuseEnded(plan.block, plan.p)
  return append(plan, { kind: 'abandon', sha: await commitId(plan, deps, 'abandon'), reason })
}

function verbBlock(plan: Loaded, rest: string[], ctx: PlanContext, verdict: 'BLOCKED' | 'UNBLOCKED'): number {
  const verb = verdict === 'BLOCKED' ? 'block' : 'unblock'
  if (rest.length !== 1) throw new Usage(`zhrn plan ${verb} <phase>`)
  const { block, p } = plan
  refuseEnded(block, p)
  const { name: phase, status } = phaseOf(plan, rest[0], verb)
  if (verdict === 'BLOCKED' && status === 'blocked') return refuse(ctx, REFUSALS.phaseBlocked(phase, p))
  if (verdict === 'UNBLOCKED' && status !== 'blocked') return refuse(ctx, REFUSALS.phaseNotBlocked(phase, p))
  return append(plan, { kind: 'v', phase, seq: nextSeq(block, 'v', phase), verdict, mode: null, judge: null, judgeModel: null, judgedSha: null, proofHash: null })
}

/** Writes the plan with one line added at the end of `## Log` and, when given, a new block; every other byte is kept. */
function writeLog(plan: Loaded, entry: string, noLog: Refusal, block?: Block): void {
  const twoLogs = secondLogLine(plan.text)
  if (twoLogs !== null) throw new Refused(REFUSALS.twoLogs(twoLogs, plan.p))
  const at = logInsertion(plan.text, plan.end)
  if (at === null) throw new Refused(noLog)
  const stamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  const original = Buffer.from(plan.text, 'latin1')
  atomicWrite(plan.path, Buffer.concat([
    block === undefined ? original.subarray(0, plan.end) : Buffer.from(serializeBlock(block), 'utf8'),
    original.subarray(plan.end, at.pos),
    Buffer.from(`${at.newlineBefore ? '\n' : ''}- ${stamp} — ${entry}\n`, 'utf8'),
    original.subarray(at.pos),
  ]))
}

/** base: write the block's one base line from the Log baselines and record that derivation in ## Log. */
function verbBase(plan: Loaded, rest: string[], ctx: PlanContext): number {
  if (rest.length > 0) throw new Usage('zhrn plan base takes no arguments besides --plan')
  const { block, p } = plan
  refuseEnded(block, p)
  refuseNoPhases(plan)
  if (block.base !== null) return refuse(ctx, REFUSALS.baseExists(p))
  const derived = baseFromLog(plan.text)
  if (!derived.ok) return refuse(ctx, derived.reason === 'rc-above-255' ? REFUSALS.baselineRc(derived.rc, p) : REFUSALS.noBaseline(p))
  const why = `plan — decision — base: none → ${derived.sha} rc=${derived.rc} from ${derived.lines} Log baseline line(s) (zhrn plan base)`
  writeLog(plan, why, REFUSALS.noBaseline(p), { ...block, base: { sha: derived.sha, rc: derived.rc } })
  ctx.stdout(`base: ${derived.sha} rc=${derived.rc}\n`)
  return EXIT.OK
}

const LOG_KINDS = ['start', 'done', 'blocked', 'decision']

/** log: insert one `## Log` line after the last one; the block keeps its bytes. */
function verbLog(plan: Loaded, rest: string[], ctx: PlanContext): number {
  const [where, kind, ...words] = rest
  const raw = words.join(' ')
  const text = raw.trim()
  if (where === undefined || kind === undefined || text === '') throw new Usage('zhrn plan log <phase>[/<task>] start|done|blocked|decision <text>')
  if (!LOG_KINDS.includes(kind)) throw new Usage(`log kind must be one of ${LOG_KINDS.join('|')}, got ${kind}`)
  if (/[\r\n]/.test(where + raw)) throw new Usage('a Log line takes no line break')
  refuseEnded(plan.block, plan.p)
  if (!/^[^\s/—]+(\/[^\s/—]+)?$/.test(where)) throw new Usage('the Log place is <phase> or <phase>/<task>, without spaces or —')
  const phase = where.split('/')[0] as string
  if (phase !== 'plan') phaseOf(plan, phase, 'log')
  writeLog(plan, `${where} — ${kind} — ${text}`, REFUSALS.noLog(plan.p))
  return EXIT.OK
}

// ── Run contract ────────────────────────────────────────────────────────────

const diffOf = (root: string, deps: VerbDeps) => (from: string, to: string): string[] | null => (deps.changedPaths ?? gitChangedPaths)(root, from, to)

/** A role name as the roles line holds it. */
function roleFlag(flags: Map<string, string[]>, flag: string): string {
  const role = one(flags, flag)
  // The length keeps the next line and the refusals that name a role in 160 bytes.
  if (!isPhaseName(role) || role.length > 32) throw new Usage(`${flag} must match [a-z0-9][a-z0-9-]* and have at most 32 characters`)
  return role
}

function shaFlag(flags: Map<string, string[]>): string {
  const sha = one(flags, '--sha')
  if (!FULL_SHA.test(sha)) throw new Usage('--sha must be 40 or 64 lowercase hex characters')
  return sha
}

function contractOf({ block, p }: Loaded): Contract {
  if (block.contract === null) throw new Refused(REFUSALS.notLocked(p))
  return block.contract
}

/** The contract hash of the plan as it is now; refuses a plan without one Goal. */
function hashNow(plan: Loaded): string {
  const goal = oneGoal(plan)
  if (typeof goal === 'string') throw new Refused(REFUSALS.goalUnfit(goal, plan.p))
  return contractHash(contractOf(plan), goal)
}

const answerLine = (block: Block, ask: Ask, answer: 'yes' | 'no', by: string, sha: string, hash: string): AnswerLine =>
  ({ kind: 'a', ask, seq: (lastAnswer(block, ask)?.seq ?? 0) + 1, answer, by, sha, contractHash: hash })

/** Refuses unless --confirm is the hash of the Goal as it is now; without --confirm it prints what is to be confirmed. */
function confirmed(plan: Loaded, given: string | null, verb: string, args: string[], ctx: PlanContext): string {
  const hash = hashNow(plan)
  if (given === hash) return hash
  if (given === null) {
    const { until, decides, accepts } = contractOf(plan)
    const goal = Buffer.from(plan.goal()?.bytes ?? '', 'latin1').toString('utf8')
    // What the readers took from the Goal, so that a command they missed can be seen before the yes.
    const proofs = (plan.goal()?.requirements ?? []).flatMap(({ id, checks }) => checks.map((check) => `proof ${id}: ${Buffer.from(check, 'latin1').toString('utf8')}\n`)).join('')
    ctx.stdout(`${goal}\nuntil: ${until}\nroles: ${decides} ${accepts}\n${proofs}hash: ${hash}\n`)
  }
  const at = args.indexOf('--confirm')
  throw new Refused(REFUSALS.confirmGoal(given, hash, verb, at === -1 ? args : args.filter((_, i) => i !== at && i !== at + 1)))
}

/** lock: the contract and the first goal yes in one write. args: as invoked, for the printed --confirm command. */
async function verbLock(plan: Loaded, rest: string[], args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const { positional, flags } = parseFlags(rest, ['--until', '--decides', '--accepts', '--by', '--confirm'])
  const { block, p } = plan
  if (positional.length > 0) throw new Usage('zhrn plan lock takes no arguments besides its flags')
  if (!flags.has('--until')) return refuse(ctx, REFUSALS.lockUsage('--until', `missing, one of ${UNTIL.join(' ')}`, p))
  const contract: Contract = { until: oneOf(UNTIL, flags.get('--until')?.[0], '--until'), decides: roleFlag(flags, '--decides'), accepts: roleFlag(flags, '--accepts') }
  const by = roleFlag(flags, '--by')
  refuseEnded(block, p)
  if (block.contract !== null) return refuse(ctx, REFUSALS.alreadyLocked(p))
  if (block.phases.length > 0) return refuse(ctx, REFUSALS.lockAfterPhases(p))
  if ([contract.decides, contract.accepts].includes('agent')) return refuse(ctx, REFUSALS.lockUsage('roles', 'agent cannot decide or accept', p))
  const next: Loaded = { ...plan, block: { ...block, contract } }
  const problem = goalProblem(next, by)
  if (problem !== null) return refuse(ctx, REFUSALS.goalUnfit(problem, p))
  const hash = confirmed(next, flags.get('--confirm')?.[0] ?? null, 'lock', args, ctx)
  const line = answerLine(block, 'goal', 'yes', by, await commitId(plan, deps, 'lock'), hash)
  atomicWrite(plan.path, serializeBlock({ ...next.block, records: [...block.records, line] }) + plan.text.slice(plan.end))
  return EXIT.OK
}

const ANSWER_USAGE = 'zhrn plan answer goal|deploy|accept yes|no --by <role>, or zhrn plan answer live --sha <sha> --version-cmd <cmd> -- <check>'

/** answer goal|deploy|accept: what a person said, or the agent about the Goal. */
async function verbAnswer(plan: Loaded, rest: string[], args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const [asked, ...more] = rest
  if (asked !== 'goal' && asked !== 'deploy' && asked !== 'accept') throw new Usage(ANSWER_USAGE)
  const { positional, flags } = parseFlags(more, ['--by', asked === 'goal' ? '--confirm' : '--sha'])
  if (positional.length !== 1) throw new Usage(ANSWER_USAGE)
  const said = oneOf(['yes', 'no'] as const, positional[0], 'the answer')
  const by = roleFlag(flags, '--by')
  const sha = asked === 'goal' ? undefined : shaFlag(flags)
  const { block, p } = plan
  refuseEnded(block, p)
  const contract = contractOf(plan)
  if (asked === 'deploy' && contract.until !== 'live') return refuse(ctx, REFUSALS.notAsked(asked, contract.until, p))
  if (!mayAnswer(contract, asked, by)) {
    return refuse(ctx, REFUSALS.mayNotAnswer(asked, by, asked === 'accept' ? contract.accepts : asked === 'deploy' ? contract.decides : `${contract.decides} or agent`, p))
  }
  let hash: string
  if (asked === 'goal') {
    const problem = said === 'yes' ? goalProblem(plan, by) : null
    if (problem !== null) return refuse(ctx, REFUSALS.goalUnfit(problem, p))
    hash = confirmed(plan, flags.get('--confirm')?.[0] ?? null, 'answer', args, ctx)
  } else {
    hash = hashNow(plan)
    if (diffOf(plan.root, deps)(sha as string, sha as string) === null) return refuse(ctx, REFUSALS.commitUnresolved('--sha', sha as string))
  }
  return append(plan, answerLine(block, asked, said, by, await commitId(plan, deps, 'answer', sha), hash))
}

/** Refuses unless every phase is judged and sha is what deploy and accept approved, apart from the plan file (R11). */
function refuseUnapproved(plan: Loaded, sha: string, deps: VerbDeps): void {
  const { block, p, slug, root } = plan
  refuseEnded(block, p)
  const contract = contractOf(plan)
  if (contract.until !== 'live') throw new Refused(REFUSALS.notAsked('deploy', contract.until, p))
  refuseUnjudged(plan)
  for (const ask of ['goal', 'deploy', 'accept'] as const) if (!approved(plan, ask)) throw new Refused(REFUSALS.noApproval(ask, p))
  const changed = changedSinceApproval(plan, slug, sha, diffOf(root, deps))
  if (changed === null) throw new Refused(REFUSALS.commitUnresolved('--sha', `${sha.slice(0, 7)} or an approved commit`))
  if (changed.length > 0) throw new Refused(REFUSALS.changedSince(changed, contract.decides, p))
  const unjudged = changedSinceGate(plan, slug, sha, diffOf(root, deps))
  if (unjudged === null) throw new Refused(REFUSALS.commitUnresolved('--sha', 'a judged commit (if it is gone, gate again on the commit to deploy)'))
  if (unjudged.paths.length > 0) throw new Refused(REFUSALS.changedSinceGate(unjudged.paths, unjudged.phase, p))
}

/** Refuses while the last live check since the deploy yes is a failed one: no retry clears it, the owner does. */
function refuseLiveNo(plan: Loaded): void {
  const used = sinceDeploy(plan.block)
  if (used?.answer === 'no') throw new Refused(REFUSALS.liveNo(used.sha, contractOf(plan).decides, plan.p))
}

/** What the version command prints, or a refusal when it fails. */
async function runningVersion(plan: Loaded, cmd: string, ctx: PlanContext, deps: VerbDeps): Promise<string> {
  const { code, out } = await (deps.runVersion ?? runVersionCommand)(cmd, plan.root, ctx.env)
  if (code !== 0) throw new Refused(REFUSALS.versionCmd(`it exited ${code}, so the running commit is unknown`, plan.p))
  return out.replace(/\n+$/, '')
}

/**
 * may-deploy. Exit 0: sha may be deployed, once per deploy yes; ALREADY_RUNNING: it is deployed, check it. It only
 * reads, unless --start says that the deploy begins now: then the yes is used up before the deploy runs, so that one
 * that fails, or a session that dies in it, leaves its line. The lock is not held while the version command runs.
 */
async function verbMayDeploy(sel: Selected, rest: string[], args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const starts = rest.includes('--start')
  const { positional, flags } = parseFlags(rest.filter((a) => a !== '--start'), ['--sha', '--onto', '--version-cmd'])
  if (positional.length > 0) throw new Usage('zhrn plan may-deploy --sha <sha> [--onto <ref>] [--version-cmd <cmd>] [--start]')
  const sha = shaFlag(flags)
  const ready = (): Loaded => {
    const plan = read(sel, ctx)
    refuseUnapproved(plan, sha, deps)
    refuseLiveNo(plan)
    return plan
  }
  const refuseUsed = (plan: Loaded): void => {
    const used = sinceDeploy(plan.block)
    if (used !== null) throw new Refused(REFUSALS.deployUsed(used.ask === 'live' ? 'live' : 'deploying', used.sha, contractOf(plan).decides, plan.p))
  }
  const plan = ready()
  const onto = flags.get('--onto')?.[0]
  if (onto !== undefined) {
    const within = (deps.isAncestor ?? gitIsAncestor)(plan.root, onto, sha)
    if (within === null) return refuse(ctx, REFUSALS.commitUnresolved('--onto', onto))
    if (!within) return refuse(ctx, REFUSALS.notOnto(onto, sha))
  }
  const cmd = flags.get('--version-cmd')?.[0]
  if (cmd !== undefined && (await runningVersion(plan, cmd, ctx, deps)) === sha) {
    ctx.stdout(`${sha.slice(0, 7)} already running; next: zhrn plan answer live --sha <sha> --version-cmd <cmd>${plan.p} -- <check>\n`)
    return ALREADY_RUNNING
  }
  refuseUsed(plan)
  if (!starts) return EXIT.OK
  return locked(sel, ctx, deps, ['may-deploy', args], async () => {
    const now = ready()
    refuseUsed(now)
    return append(now, answerLine(now.block, 'deploying', 'yes', 'agent', await commitId(now, deps, 'may-deploy', sha), hashNow(now)))
  })
}

/**
 * answer live: runs the check on the running commit and writes the line from its exit
 * code. The lock is not held while the commands run, so the plan is read again before
 * each write. A recheck over a yes that still backs a close writes a no first: a crash in the middle
 * leaves no yes that nothing backs. A pass counts only when the version is still sha
 * after the check and no other deploy or live answer came in between.
 */
async function verbLive(sel: Selected, rest: string[], tail: string[] | null, args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  const { positional, flags } = parseFlags(rest, ['--sha', '--version-cmd'])
  const check = tail?.length === 1 ? (tail[0] as string).trim() : ''
  if (positional.length > 0 || check === '') throw new Usage('zhrn plan answer live --sha <sha> --version-cmd <cmd> -- <check>, the check as one string')
  const sha = shaFlag(flags)
  const versionCmd = one(flags, '--version-cmd')
  const ready = (): Loaded => {
    const plan = read(sel, ctx)
    refuseUnapproved(plan, sha, deps)
    return plan
  }
  const line = async (plan: Loaded, answer: 'yes' | 'no'): Promise<AnswerLine> => answerLine(plan.block, 'live', answer, 'agent', await commitId(plan, deps, 'answer', sha), hashNow(plan))
  const turns = ({ block }: Loaded): number => block.records.filter((r) => r.kind === 'a' && (r.ask === 'deploy' || r.ask === 'deploying' || r.ask === 'live')).length
  const plan = ready()
  refuseLiveNo(plan)
  await commitId(plan, deps, 'answer', sha)
  const running = await runningVersion(plan, versionCmd, ctx, deps)
  if (running !== sha) return refuse(ctx, REFUSALS.versionCmd(`it prints ${plain(running.slice(0, 60)) || 'nothing'}, not ${sha}`, sel.p))
  let begun = 0
  await locked(sel, ctx, deps, ['answer', args], async () => {
    const now = ready()
    refuseLiveNo(now)
    const again = sinceDeploy(now.block)?.ask === 'live'
    begun = turns(now) + (again ? 1 : 0)
    return again ? append(now, await line(now, 'no')) : EXIT.OK
  })
  const rc = await deps.runProof(check, sel.root, ctx.env)
  const after = rc === 0 ? await (deps.runVersion ?? runVersionCommand)(versionCmd, sel.root, ctx.env) : null
  const moved = after !== null && (after.code !== 0 || after.out.replace(/\n+$/, '') !== sha)
  return locked(sel, ctx, deps, ['answer', args], async () => {
    if (rc === 0 && !moved) {
      const now = ready()
      if (turns(now) !== begun) return refuse(ctx, REFUSALS.liveCrossed(now.p))
      return append(now, await line(now, 'yes'))
    }
    // A failed check is recorded whatever happened to the approvals meanwhile.
    const now = read(sel, ctx)
    refuseEnded(now.block, now.p)
    const no = await line(now, 'no')
    if (rc === 127 && logInsertion(now.text, now.end) !== null && secondLogLine(now.text) === null) {
      writeLog(now, 'plan — blocked — environment: the live check exited 127, a command it needs is missing', REFUSALS.noLog(now.p), { ...now.block, records: [...now.block.records, no] })
    } else append(now, no)
    return refuse(ctx, moved ? REFUSALS.versionMoved(now.p) : REFUSALS.checkFailed(rc, now.p))
  })
}

// ── baseline ────────────────────────────────────────────────────────────────
//
// The retired baseline script as a verb (R15). Same order and exit codes as the
// script: 0 once the lines are appended, whatever the commands returned; 2 on
// usage, no repository, no commands, no single plan, no ## Log or no HEAD.
// Intended differences:
// - --plan takes a slug, not a file; an empty active plan counts as active, and
//   README.md in active/ is not a plan (select.ts).
// - Exit 1, before any command runs, when the plan cannot be written (a read-only
//   plan or directory); exit 1, after the commands ran, when the plan lock is still
//   held after LOCK_WAIT_MS. Either way nothing is recorded. The commands run
//   unlocked; only the append holds the lock.
// - Command output comes through one pipe, so the verb returns at that pipe's EOF:
//   a command that leaves a background process holding its stdout keeps the verb
//   waiting until that process exits or closes it (the script returns at once).
//   Output that is not UTF-8 is echoed with U+FFFD; the Log line is unchanged.
// - The append is an atomic rename (atomicWrite), as for every writing verb: the
//   plan file comes back with the default mode, and a symlinked plan is replaced
//   by a regular file instead of writing through the link.

const BASELINE_USAGE = 'zhrn plan baseline [--plan <slug>] [--list] [-- <cmd>...]'

/**
 * `bash -c <cmd>` in root, as the script runs it, inside a bash that sends its
 * stderr to its stdout: one pipe keeps the command's two streams in order, and
 * out gets them as they arrive.
 */
export async function runBaselineCommand(cmd: string, root: string, env: Record<string, string | undefined>, out: (text: string) => void): Promise<number> {
  const child = Bun.spawn(['bash', '-c', 'bash -c "$1" 2>&1', 'bash', cmd], { cwd: root, env, stdin: 'inherit', stdout: 'pipe', stderr: 'inherit' })
  const decoder = new TextDecoder()
  for await (const chunk of child.stdout) {
    const text = decoder.decode(chunk, { stream: true })
    if (text !== '') out(text)
  }
  const tail = decoder.decode()
  if (tail !== '') out(tail)
  const code = await child.exited
  const signal = child.signalCode === null ? undefined : osConstants.signals[child.signalCode as keyof typeof osConstants.signals]
  return signal === undefined ? code : 128 + signal
}

function baselineRefused(ctx: PlanContext, message: string): number {
  ctx.stderr(`baseline: ${message}\n`)
  return EXIT.USAGE
}

/**
 * Refuses a plan baseline cannot write to: closed, abandoned or of an unknown
 * version. An old-shape plan has no block and passes, as does a malformed one:
 * only the Log is written.
 */
function refuseUnloggable(text: string, sel: Selected, ctx: PlanContext): void {
  const parsed = readPlan(text)
  if (parsed.ok) refuseEnded(parsed.plan.block, sel.p)
  else if (parsed.reason !== 'absent' && parsed.reason !== 'malformed') throw new Refused(unreadable(sel, ctx, parsed))
}

async function verbBaseline(args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  // Words after `--` are commands, never flags: a command may itself hold --plan.
  const dash = args.indexOf('--')
  const flag = takePlanFlag(dash === -1 ? args : args.slice(0, dash))
  if (!flag.ok) return usage(ctx, flag.usage)
  let list = false
  for (const a of flag.rest) {
    if (a === '--list') list = true
    else if (a === '-h' || a === '--help') {
      ctx.stdout(`usage: ${BASELINE_USAGE}\n`)
      return EXIT.OK
    } else return usage(ctx, BASELINE_USAGE)
  }
  const root = findRoot(ctx.cwd)
  if (root === null) return baselineRefused(ctx, 'not inside a git repository')

  let cmds = dash === -1 ? [] : args.slice(dash + 1)
  if (cmds.length === 0) {
    const agents = join(root, 'AGENTS.md')
    if (!existsSync(agents) || !statSync(agents).isFile()) return baselineRefused(ctx, 'no AGENTS.md and no -- cmd given')
    cmds = gateCommands(readFileSync(agents, 'utf8'))
  }
  if (cmds.length === 0) return baselineRefused(ctx, 'no gate commands found')
  if (list) {
    ctx.stdout(cmds.map((c) => `${c}\n`).join(''))
    return EXIT.OK
  }

  const sel = selectPlan(listActive(root), flag.plan)
  if (!sel.ok) {
    ctx.stderr(formatRefusal(sel.refusal))
    return EXIT.USAGE
  }
  const path = planPath(root, sel.slug)
  const target: Selected = { root, slug: sel.slug, path, p: planFlag(sel.flagNeeded || flag.plan !== null ? sel.slug : null) }
  const raw = readFileSync(path)
  /** Why the entries have no place to go, or null. */
  const noPlace = (text: string): string | null => {
    if (!hasLog(text)) return `${fromCwd(ctx, path)} has no ## Log section`
    const second = secondLogLine(text)
    return second === null ? null : `${fromCwd(ctx, path)} has two ## Log sections (second at line ${second})`
  }
  const lost = noPlace(raw.toString('latin1'))
  if (lost !== null) return baselineRefused(ctx, lost)
  const sha = await deps.resolveHead(root)
  if (sha === null) return baselineRefused(ctx, 'no HEAD commit to baseline')
  refuseUnloggable(raw.toString('latin1'), target, ctx)
  const phase = activePhase(raw.toString('utf8'))
  // A plan that cannot take the append refuses before the commands run, not after.
  await writing(target, ctx, () => checkWritable(path))

  const run = deps.runBaseline ?? runBaselineCommand
  let entries = ''
  for (const cmd of cmds) {
    ctx.stderr(`🧪 baseline: ${cmd}\n`)
    const rc = await run(cmd, root, ctx.env, (text) => ctx.stderr(text))
    ctx.stderr(`   rc=${rc}\n`)
    entries += baselineEntry(new Date(), phase, sha, cmd, rc)
  }
  // The commands may have run for minutes: read the plan again under the lock.
  return locked(target, ctx, deps, ['baseline', args], () => {
    const text = readFileSync(path, 'latin1')
    const lostNow = noPlace(text)
    if (lostNow !== null) return baselineRefused(ctx, lostNow)
    refuseUnloggable(text, target, ctx)
    // Plans are written as latin1 (atomicWrite); the entries go in as their UTF-8 bytes.
    atomicWrite(path, appendToLog(text, Buffer.from(entries, 'utf8').toString('latin1')))
    ctx.stdout(entries)
    return EXIT.OK
  })
}

export function isPlanVerb(word: string): word is VerbName {
  return (PLAN_VERBS as readonly string[]).includes(word)
}

/** runVerb with injected side effects; runVerb uses defaultDeps. */
export async function runVerbWith(verb: VerbName, args: string[], ctx: PlanContext, deps: VerbDeps): Promise<number> {
  try {
    if (!isPlanVerb(verb)) return usage(ctx, `unknown plan verb ${verb}`)
    if (verb === 'new') return await verbNew(args, ctx, deps)
    // baseline works on any plan with a ## Log, block or not, and selects its own plan (exit 2, as the script).
    if (verb === 'baseline') return await verbBaseline(args, ctx, deps)
    if (verb === 'migrate' && deps.migrate === undefined) {
      ctx.stderr('error: zhrn plan migrate is not available in this build\n')
      return EXIT.INTERNAL
    }
    // The live check after `--` is a command, never flags: it may itself hold --plan.
    const dash = verb === 'answer' ? args.indexOf('--') : -1
    const selected = select(dash === -1 ? args : args.slice(0, dash), ctx)
    if (!selected.ok) return selected.code
    const { sel, rest } = selected
    if (verb === 'answer' && rest[0] === 'live') return await verbLive(sel, rest.slice(1), dash === -1 ? null : args.slice(dash + 1), args, ctx, deps)
    if (dash !== -1) throw new Usage(ANSWER_USAGE)
    if (verb === 'may-deploy') return await verbMayDeploy(sel, rest, args, ctx, deps)
    if (verb === 'migrate') {
      const migrate = deps.migrate as NonNullable<VerbDeps['migrate']>
      return await locked(sel, ctx, deps, [verb, args], () => runMigrate(sel, rest, ctx, migrate))
    }
    const run = async (): Promise<number> => {
      const plan = read(sel, ctx)
      switch (verb) {
        case 'next':
          if (rest.length > 0) throw new Usage('zhrn plan next takes no arguments besides --plan')
          let line = planNext(plan, plan.block.lane)
          // Only a line that suggests a same-session verdict pays for git and the guard.
          if (line.includes('--judge same-session') && (await raisedBy(ctx)) !== null) line = planNext(plan, 'high-risk')
          ctx.stdout(line)
          return EXIT.OK
        case 'status':
          if (rest.length > 0) throw new Usage('zhrn plan status takes no arguments besides --plan')
          ctx.stdout(statusText(plan))
          return EXIT.OK
        case 'gate':
          return await verbGate(plan, rest, ctx, deps)
        case 'amend':
          return verbAmend(plan, rest, ctx)
        case 'close':
          return await verbClose(plan, rest, ctx, deps)
        case 'abandon':
          return await verbAbandon(plan, rest, ctx, deps)
        case 'block':
          return verbBlock(plan, rest, ctx, 'BLOCKED')
        case 'unblock':
          return verbBlock(plan, rest, ctx, 'UNBLOCKED')
        case 'base':
          return verbBase(plan, rest, ctx)
        case 'log':
          return verbLog(plan, rest, ctx)
        case 'lock':
          return await verbLock(plan, rest, args, ctx, deps)
        case 'answer':
          return await verbAnswer(plan, rest, args, ctx, deps)
      }
      return usage(ctx, `unknown plan verb ${verb}`)
    }
    // Readers need no lock: every write is one rename, so a read sees a whole file.
    return (WRITING_VERBS as readonly string[]).includes(verb) ? await locked(sel, ctx, deps, [verb, args], run) : await run()
  } catch (error) {
    if (error instanceof Usage) return usage(ctx, error.message)
    if (error instanceof Refused) return refuse(ctx, error.refusal)
    // A value the block grammar cannot hold (phase name, judge model, proof command).
    if (error instanceof BlockFormatError) return usage(ctx, `${error.field}: ${error.rule}`)
    ctx.stderr(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT.INTERNAL
  }
}

/**
 * migrate: the block-less plan becomes block + its original bytes. migrate.ts
 * reads decoded text (old Log lines use " — "), so the text is decoded only to
 * build the block; the file is written as the block's bytes followed by the
 * original bytes, untouched even where they are not UTF-8 (R12).
 */
function runMigrate(sel: Selected, rest: string[], ctx: PlanContext, migrate: NonNullable<VerbDeps['migrate']>): number {
  if (rest.length > 0) throw new Usage('zhrn plan migrate takes no arguments besides --plan')
  const raw = readFileSync(sel.path)
  const existing = readPlan(raw.toString('latin1'))
  if (existing.ok) return refuse(ctx, REFUSALS.alreadyMigrated(sel.p))
  if (existing.reason !== 'absent') return refuse(ctx, unreadable(sel, ctx, existing))
  const decoded = raw.toString('utf8')
  let migration: { text: string; issues: string[] }
  try {
    migration = migrate(decoded)
  } catch (error) {
    if (error instanceof MigrateError) return refuse(ctx, REFUSALS.notMigratable(error.field, error.rule, sel.slug, noHistory(decoded, decoded) ? (oldLane(decoded) ?? 'normal') : null))
    throw error
  }
  if (!migration.text.endsWith(decoded)) throw new Error('migrate changed the original text')
  const block = migration.text.slice(0, migration.text.length - decoded.length)
  atomicWrite(sel.path, Buffer.concat([Buffer.from(block, 'utf8'), raw]))
  for (const issue of migration.issues) ctx.stderr(`migrate: ${issue}\n`)
  return EXIT.OK
}

/** Frozen entry point (types.ts): runs one verb against the real git and shell. */
export function runVerb(verb: VerbName, args: string[], ctx: PlanContext): Promise<number> {
  return runVerbWith(verb, args, ctx, defaultDeps)
}
