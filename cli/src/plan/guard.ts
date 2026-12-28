// zhrn plan guard: accepts only plan diffs a verb could have produced (plan
// zhrn-plan-state, R7, R8, R12). Three modes: the staged index (pre-commit,
// pre-merge-commit), a revision range (CI, pre-push) and the commit trailer.
//
// Plans are read through model.ts only and judged on their "zhrn-plan: 1" block; the
// body is read for a base write, a migration and the Goal of a run contract
// (contract.ts holds the rules the verbs share). A plan without a block cannot be
// added or changed until it is migrated. A side in a format version this zhrn does
// not know is refused, never read as a plan without a block.
//
// Rule names, as the hook had them:
//   R2  a new approvable line re-runs its proofs      R3  high-risk forbids a same-session judge
//       (not under --range --no-proofs, the pre-push form; CI and --staged always re-run)
//   R4  the lane's proof classes are all declared     R6  an always-review path raises the lane
//   R7  a proof that cannot fail is refused           R8  high-risk or mode full names its judge
//   R6 SELF-GRANT  a new Review-exempt entry, or an entry removed from High-risk or Always-review paths
//                  (a High-risk line added where none was drops each Always-review glob it omits),
//                  in AGENTS.md needs an owner decision line that is exactly the approval of that glob
//   H3  mode full forbids a same-session judge
//   POLICY        .monows/proof-policy.json at the base names code domains; on a changed path one matches, an
//                 approvable line's set lists the domain's class
//   COVERED       a range that touches such a domain passes the domain's checks, run again here, with or without
//                 a plan; --staged only names them
//   POLICY WEAKEN any part of a domain removed or lowered in .monows/proof-policy.json needs an owner decision line
// Nothing read from the environment relaxes a rule here. ZHRN_DEFAULT_BRANCH
// only names the branch a range forks from; the pre-push hook also reads it to
// pass --no-proofs, and only for a ref proven not to be the default.

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve as resolvePath } from 'node:path'
import { globMatches, pathLists } from '../paths'
import { baseFromLog, secondLogLine } from './baseline'
import { currentProofSet, endLine, isEndLine, lastVLine, proofSetHash, recordTopic, serializeRecord } from './block'
import { changedPathsArgs, closeProblem, goalProblem, missingAcceptance } from './contract'
import { askCommand } from './refuse'
import { createGitReader } from './gitread'
import {
  answered,
  approvable,
  contractHash,
  lastAnswer,
  mayAnswer,
  phaseDone,
  phaseStates,
  readBody,
  readPlan,
  REQUIRED_CLASSES,
  type LogEntry,
  type Plan,
} from './model'
import {
  POLICY_FILE,
  POLICY_SHAPE,
  VERSION_1,
  coveredDomains,
  lackedClasses,
  covers,
  matchedDomains,
  parseProofPolicy,
  policyLosses,
  shellWord,
  simpleCommands,
  type PolicyDomain,
} from './policy'
import { findRoot } from './select'
import builtinModels from '../../../models.json'
import { checkMessage, prepareMessage, trailerPhase, type PlanTrailer } from './trailer'
import {
  ACTIVE_PLANS_DIR,
  ASKS,
  COMPLETED_PLANS_DIR,
  END_WORD,
  EXIT,
  FLAG_NO_PROOFS,
  FLAG_RANGE,
  FLAG_STAGED,
  FLAG_TRAILER,
  FULL_SHA,
  PLANS_DIR,
  PROOF_CLASSES,
  type Block,
  type BlockRecord,
  type GitReader,
  type Lane,
  type PlanContext,
  type ProofClass,
  type ProofSet,
  type Refusal,
  type VLine,
} from './types'

// check/formal.ts imports the wrapper's option parser from here.
export { DEFAULT_FORMAL_TIMEOUT, parseFormalArgs, type FormalArgs, type FormalOptions } from './policy'

// ── Seams ───────────────────────────────────────────────────────────────────

export interface GitResult {
  code: number
  stdout: string
}

export interface ProofResult {
  code: number
  output: string
}

/** How long one proof may run, and how long the checks of all touched policy domains may run together. */
const PROOF_LIMIT_MS = 300_000

/** Everything the guard touches outside its arguments; tests pass fakes. */
export interface GuardDeps {
  /** Runs git in ctx.cwd; never throws on a non-zero exit. */
  git(args: string[], input?: string): GitResult
  /** Reads through one git process (gitread.ts); without one, blobs come from git show. */
  reader?: GitReader
  /** The git dir of this worktree, found without a spawn; null when it cannot be. */
  gitDir?(): string | null
  /** Whether a full ref name exists, read from disk; null when only git can tell. */
  hasRef?(ref: string): boolean | null
  /** Runs one proof command through sh -c at the repository root; 124 when it outlives the limit (default PROOF_LIMIT_MS). */
  runProof(command: string, limitMs?: number): ProofResult
  readFile(path: string): string | null
  writeFile(path: string, text: string): void
}

/** The revision range a judged line must name, or why none resolves (fail closed). */
export interface JudgeRange {
  /** Null when the range has no lower commit (no default branch, or an empty-tree base). */
  lower: string | null
  upper: string
  /** judges names from models.json at the lower bound: the model families a judge_model may name. */
  allow: string[]
  inRange(sha: string): boolean
}

export interface RuleEnv {
  /** Repository-relative plan path. */
  path: string
  /** The declared lane, raised to high-risk by an always-review path (R6). */
  effectiveLane(declared: Lane): Lane
  judgeRange(): JudgeRange | string
  runProof(command: string): ProofResult
  /** Record lines a merge parent already holds. */
  known: Set<string>
  /** The same lines, one set per merge parent. Unset, known stands in as a single parent. */
  parents?: Set<string>[]
  /** completed/<slug>.md while active/<slug>.md still exists: a copy, not a move. */
  activeCopy: boolean
  /** Steps that undo the diff, for a block over an old plan; else the plan is stashed. */
  undo?: string | undefined
  /** The step that takes this file out again when it is a copy. */
  drop?: string
  say(text: string): void
  /** True when no default branch resolved, so a lane below high-risk was judged high-risk (fail closed). */
  noDefaultBranch?: boolean
  /** --no-proofs (pre-push): a cannot-fail proof is still refused; the others are not re-executed. */
  skipProofs?: boolean
  /** POLICY: the domains of .monows/proof-policy.json at the base that the changed paths match, or why it cannot tell (fail closed). Unset: none. */
  proofPolicy?(): PolicyDomain[] | string
  /** The paths that differ between two commits; null when git cannot tell. Unset: it cannot tell (fail closed). */
  diffPaths?(from: string, to: string): string[] | null
}

// ── Shared rules ────────────────────────────────────────────────────────────

/** check-risk.md "Always-review paths": the built-in list; AGENTS.md adds its own. The proof policy raises the lane too. */
const RISKY_GLOBS = [
  'AGENTS.md', POLICY_FILE, '.github/*', '.gitlab-ci.yml', '*Cargo.toml', '*Cargo.lock', '*package.json', '*package-lock.json',
  '*bun.lock', '*pnpm-lock.yaml', '*yarn.lock', '*go.mod', '*go.sum', '*migrations/*', '*schema*',
]

function slugOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '')
}

/**
 * R6: the lane globs of the given AGENTS.md texts (parsed by cli/src/paths), after the built-ins.
 * Per text: its "- High-risk paths:" globs; a text with none falls back to its "- Always-review paths:" globs.
 * An empty "- High-risk paths:" line counts as none and falls back too (fail closed): it cannot
 * mean "no AGENTS.md path raises the lane"; list a path that matches nothing for that.
 */
export function reviewGlobs(policies: string[]): string[] {
  return [
    ...RISKY_GLOBS,
    ...policies.flatMap((text) => {
      const lists = pathLists(text)
      return lists['High-risk'].length > 0 ? lists['High-risk'] : lists['Always-review']
    }),
  ]
}

/** R6: the "- Review-exempt paths:" globs of the given AGENTS.md texts; a match never raises the lane. */
export function exemptGlobs(policies: string[]): string[] {
  return policies.flatMap((text) => pathLists(text)['Review-exempt'])
}

/** R6 LANE-RAISE: null paths means no range resolved, which judges at high-risk. AGENTS.md and the proof policy are never exempt (as the retired risk-facts script's is_exempt). */
export function raiseLane(declared: Lane, paths: string[] | null, globs: string[], exempt: string[] = []): Lane {
  return declared === 'high-risk' || paths === null || raisingPath(paths, globs, exempt) !== undefined ? 'high-risk' : declared
}

/** The first path that raises the lane. */
function raisingPath(paths: string[], globs: string[], exempt: string[]): string | undefined {
  const exempted = (p: string): boolean => p !== 'AGENTS.md' && p !== POLICY_FILE && exempt.some((g) => globMatches(g, p))
  return paths.find((p) => !exempted(p) && globs.some((g) => globMatches(g, p)))
}

/** Every path that differs between the fork from the default branch and HEAD, both sides of a rename; null when git cannot tell. */
function pathsSinceFork(deps: GuardDeps, from: string): string[] | null {
  const since = deps.git(['diff', '--name-only', '--no-renames', '--no-relative', '-z', from + '...HEAD'])
  return since.code === 0 ? since.stdout.split('\0').filter((p) => p !== '') : null
}

/**
 * For `gate` and `next`: the path on this branch, staged ones included, that makes the guard judge a lower lane as
 * high-risk. A glob the default branch added since the fork raises it too, as the push after the merge would; an
 * exemption counts only once this branch holds it. Null as well when no default branch resolves: the guard refuses
 * that commit and names the cause itself.
 */
export async function laneRaisedBy(ctx: PlanContext): Promise<string | null> {
  const deps = defaultGuardDeps(ctx)
  const from = await defaultBranch(deps, ctx)
  const since = from === null ? null : pathsSinceFork(deps, from)
  if (from === null || since === null) return null
  const policies: string[] = []
  for (const rev of [from, 'HEAD', INDEX]) policies.push((await readBlob(deps, rev, 'AGENTS.md')) ?? '')
  return raisingPath([...changes(deps, 'HEAD', INDEX).paths, ...since], reviewGlobs(policies), exemptGlobs(policies.slice(1))) ?? null
}

/** R8: judge_model names the model the judge ran on: a judges family such as "opus" allows opus, claude-opus and claude-opus-5-5; never claude-opus-x. */
export function judgeModelAllowed(model: string, allow: string[]): boolean {
  return allow.some((name) => new RegExp('^(claude-)?' + name.replace(/\./g, '\\.') + '(-[0-9]+([.-][0-9]+)*)?$').test(model))
}

/** A segment R7 reads as a no-op: true, :, exit 0, echo or printf. */
function noopSegment(segment: string): boolean {
  return /^(true|:|\/(usr\/)?bin\/true|exit|exit[ \t]+0)$/.test(segment) || /^(echo|printf)([ \t]|$)/.test(segment)
}

/** R7: every &&, || or ; segment is a no-op (a pipe makes a segment real), or the list cannot fail (alwaysZero). */
export function proofIsTrivial(command: string): boolean {
  return everySegmentNoop(command) || alwaysZero(command)
}

function everySegmentNoop(command: string): boolean {
  for (const raw of command.split(/&&|\|\||;/)) {
    const segment = raw.trim()
    if (segment === '') continue
    if (segment.includes('|') || !noopSegment(segment)) return false
  }
  return true
}

// Commands that may end the shell or change how later failures end it; read as "ends it, non-zero".
const MAY_END_SHELL = new Set(['exit', 'exec', 'eval', 'set', 'trap', '.', 'source', 'return', 'command', 'builtin'])
// Compound commands (if, loops, case, { }, functions) are not evaluated: their list is left to everySegmentNoop.
const SHELL_RESERVED = new Set(['if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'select', '{', '}', 'function', '[[', ']]', 'coproc'])

/** The command word: past a leading ! and VAR=value assignments. */
function commandWord(words: string[]): string | undefined {
  return words.find((word) => word !== '!' && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word))
}

/**
 * R7 (r7-gap): true when the &&, || and ; list exits 0 whatever its real commands return
 * (`bun test || true`, `bun test; echo done`, `true || bun test`). A no-op segment sets status 0
 * (exit 0 included: ending the shell with 0 only adds 0 outcomes); any other command may give 0 or
 * not; a command in MAY_END_SHELL may end the shell non-zero, bare exit with the current status.
 * Pipes, &, $( ), backticks, subshells, open quotes and compound commands are left to everySegmentNoop: false here.
 */
function alwaysZero(command: string): boolean {
  const ops: string[] = []
  const commands = simpleCommands(command, ops)
  if (commands === null || commands.length === 0) return false
  if (ops.length === commands.length && (ops[ops.length - 1] === ';' || ops[ops.length - 1] === '\n')) ops.pop()
  if (ops.length !== commands.length - 1 || ops.some((op) => op !== '&&' && op !== '||' && op !== ';' && op !== '\n')) return false
  if (commands.some((words) => SHELL_RESERVED.has(commandWord(words) ?? ''))) return false
  let running = new Set<number>([0])
  const ended = new Set<number>()
  commands.forEach((words, i) => {
    const op = i === 0 ? ';' : (ops[i - 1] as string)
    const next = new Set<number>()
    for (const status of running) {
      const runs = op === ';' || op === '\n' || (op === '&&' ? status === 0 : status !== 0)
      if (!runs) next.add(status)
      else if (words.length === 1 && words[0] === 'exit') ended.add(status)
      else if (noopSegment(words.join(' '))) next.add(0)
      else if (MAY_END_SHELL.has(commandWord(words) ?? '')) ended.add(1)
      else next.add(0).add(1)
    }
    running = next
  })
  return [...running, ...ended].every((status) => status === 0)
}

function runsCargoTest(command: string): boolean {
  return /(^|[^A-Za-z0-9_-])cargo(\s+\+\S+)?\s+test(\s|$)/.test(command)
}

function cargoTestsPassed(output: string): number {
  let passed = 0
  for (const line of output.split('\n')) {
    if (!line.startsWith('test result: ')) continue
    const words = line.split(/\s+/)
    words.forEach((word, i) => {
      if (/^passed;?$/.test(word)) passed += Number(words[i - 1] ?? 0) || 0
    })
  }
  return passed
}

/** R7 then R2 over a proof list; one refusal per proof that is trivial, fails or tests nothing. */
function proofRefusals(label: string, proofs: string[], env: RuleEnv, next: string): Refusal[] {
  const refusals: Refusal[] = []
  for (const command of proofs) {
    if (proofIsTrivial(command)) {
      const why = everySegmentNoop(command) ? 'only true, :, exit 0, echo or printf' : 'its exit status is always 0, as after || true or ; true'
      refusals.push({ field: label, rule: 'proof cannot fail (' + why + '): ' + command, next })
      continue
    }
    if (env.skipProofs === true) {
      env.say('proof not re-executed (--no-proofs) [' + label + ']: ' + command + '\n')
      continue
    }
    env.say('re-executing proof [' + label + ']: ' + command + '\n')
    const result = env.runProof(command)
    if (result.code !== 0) {
      const tail = result.output.trimEnd().split('\n').slice(-3).join(' | ').slice(0, 300)
      refusals.push({ field: label, rule: 'proof exited ' + result.code + ': ' + command + (tail === '' ? '' : ' (' + tail + ')'), next })
    } else if (runsCargoTest(command) && cargoTestsPassed(result.output) === 0) {
      refusals.push({ field: label, rule: 'cargo test proof passed 0 tests: ' + command, next })
    }
  }
  return refusals
}

/** POLICY on one approvable line: its set lists the class of each matched domain. The checks themselves run in coveredRefusals. */
function policyRefusal(field: string, phase: string, lane: Lane, classes: string[], proofs: string[], env: RuleEnv): Refusal | null {
  const domains = env.proofPolicy?.() ?? []
  if (typeof domains === 'string') {
    return { field, rule: 'POLICY: ' + domains + ' (failed closed)', next: 'fix ' + POLICY_FILE + ' on the default branch so that it parses, then gate again' }
  }
  const lacks = lackedClasses(domains, classes)
  if (lacks.length === 0) return null
  const want = PROOF_CLASSES.filter((c) => REQUIRED_CLASSES[lane].includes(c) || lacks.includes(c) || classes.includes(c))
  return {
    field,
    rule: 'POLICY: changed paths match ' + POLICY_FILE + ' domain ' + domains.map((d) => d.name).join(', ') + '; the proof set lacks class ' + lacks.join(','),
    // amend replaces the whole set, so the command repeats the proofs the set already holds
    next: 'zhrn plan amend ' + phase + ' --classes ' + want.join(',') + proofs.map((c) => ' --proof ' + shellWord(c)).join(''),
  }
}

// ── New shape: the block ────────────────────────────────────────────────────

/** The one base change `zhrn plan base` may write: none to the Log derivation, with its decision line present. */
function baseWriteFromLog(oldBase: Block['base'], nextBase: Block['base'], bytes: string): boolean {
  if (oldBase !== null || nextBase === null) return false
  const text = shown(bytes)
  const derived = baseFromLog(text)
  if (!derived.ok || derived.sha !== nextBase.sha || derived.rc !== nextBase.rc) return false
  const decision = 'base: none → ' + derived.sha + ' rc=' + derived.rc + ' from ' + derived.lines + ' Log baseline line(s) (zhrn plan base)'
  return firstLog(text).some((entry) => entry.phase === 'plan' && entry.task === null && entry.kind === 'decision' && headLine(entry.text) === decision)
}

/** The entries of the plan's first ## Log section, the one the verbs write. text is decoded: a Log line has a real dash. */
function firstLog(text: string): LogEntry[] {
  // In UTF-8 text a plan without a real dash has no log line, whatever model.ts makes of its bytes.
  if (!text.includes('—')) return []
  const second = secondLogLine(text) ?? Infinity
  return readBody(text, 0).log().filter((entry) => entry.line < second)
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0] as string
}

/** The first line of a Log entry or of its text as a decision is compared: trailing whitespace never counts, whatever line follows. */
function headLine(text: string): string {
  return firstLine(text).trimEnd()
}

/** Undoes the plan change: back to HEAD when tracked, out of the index and tree when newly added. */
function restore(path: string): string {
  return 'git stash push -u -- ' + path
}

function gateCommand(phase: string, lane: Lane): string {
  const strict = lane === 'high-risk'
  return 'zhrn plan gate ' + phase + ' --verdict APPROVED --mode ' + (strict ? 'full' : 'gate') + ' --judge ' + (strict ? 'independent' : 'same-session') + ' --judge-model <id>'
}

function recordLabel(record: BlockRecord): string {
  return isEndLine(record) ? record.kind : record.kind + ' ' + recordTopic(record) + ' ' + record.seq
}

/** R3, H3, R8 on one new gate line; the first problem only, as the hook did. */
/** The R3 refusal when the lane is high-risk only because no default branch resolves: name that cause and its fix. */
const noDefaultR3 = { rule: 'R3: no default branch resolves, so the lane is judged high-risk', next: 'git push -u origin HEAD, or set ZHRN_DEFAULT_BRANCH=<branch>' }

function judgeRefusal(line: VLine, lane: Lane, env: RuleEnv, declared: Lane = lane): Refusal | null {
  const field = recordLabel(line)
  const next = gateCommand(line.phase, 'high-risk')
  if (lane === 'high-risk' && line.judge === 'same-session' && declared !== 'high-risk' && env.noDefaultBranch === true) {
    return { field, ...noDefaultR3 }
  }
  if (lane === 'high-risk' && line.judge === 'same-session') {
    return { field, rule: 'R3: the lane is high-risk (declared, or raised for an always-review path) and the judge is same-session', next }
  }
  if (line.mode === 'full' && line.judge === 'same-session') {
    return { field, rule: 'H3: mode full needs an independent judge', next }
  }
  if (lane !== 'high-risk' && line.mode !== 'full') return null
  if (line.judge !== 'independent') return { field, rule: 'R8: a high-risk or mode-full line needs judge independent', next }
  const range = env.judgeRange()
  if (typeof range === 'string') return { field, rule: 'R8: ' + range + ' (failed closed)', next: range.startsWith('no default branch') ? noDefaultR3.next : 'git fetch origin' }
  if (range.allow.length === 0) {
    return { field, rule: 'R8: models.json at ' + (range.lower ?? range.upper).slice(0, 12) + ' lists no judges (failed closed)', next: JUDGES_EDIT }
  }
  if (!judgeModelAllowed(line.judgeModel ?? '', range.allow)) {
    return { field, rule: 'R8: judge model ' + line.judgeModel + ' is not a judge in models.json: ' + range.allow.join(' '), next }
  }
  if (!range.inRange(line.judgedSha ?? '')) {
    return { field, rule: 'R8: judged sha ' + (line.judgedSha ?? '').slice(0, 12) + ' is not in the range ' + (range.lower ?? '').slice(0, 12) + '..' + range.upper.slice(0, 12), next }
  }
  return null
}

function closeRefusals(next: Block): Refusal[] {
  const refusals: Refusal[] = []
  for (const { name, last, status } of phaseStates(next)) {
    const command = gateCommand(name, next.lane)
    if (last === null || status !== 'done') {
      const why = last === null ? 'has no v line' : status === 'stale' ? 'was approved on a proof set that has since been amended (stale)' : 'ends on ' + last.verdict
      refusals.push({ field: 'close', rule: 'phase ' + name + ' ' + why + '; close needs a current APPROVED line for every phase', next: command })
      continue
    }
    if (next.lane === 'high-risk' && (last.mode !== 'full' || last.judge !== 'independent')) {
      refusals.push({ field: 'close', rule: 'lane high-risk: the last line of phase ' + name + ' must be mode full with an independent judge', next: command })
    } else if (next.lane === 'normal' && last.mode !== 'gate' && last.mode !== 'full') {
      refusals.push({ field: 'close', rule: 'lane normal: the last line of phase ' + name + ' must be mode gate or full', next: command })
    }
  }
  return refusals
}

/** latin1 plan text as the UTF-8 it holds: for a message, the Log and migrate. */
function shown(text: string): string {
  return Buffer.from(text, 'latin1').toString('utf8')
}

/**
 * R3: the last goal answer is a yes to the Goal, until and roles in this very text. R4: each acceptance command is in
 * a current proof set. An abandoned plan may end on a no or a lost command, but its Goal stays the one last answered.
 */
function contractRefusals(plan: Plan): Refusal[] {
  const { block } = plan
  const { contract } = block
  if (contract === null) return []
  const last = lastAnswer(block, 'goal')
  const goal = plan.goal()
  if (endLine(block)?.kind === 'abandon' && goal !== null && goal.second === null && last?.contractHash === contractHash(contract, goal)) return []
  const problem = goalProblem(plan, last?.by ?? contract.decides)
  if (problem !== null) return [{ field: 'goal', rule: problem, next: 'fix the ## Goal, then ' + askCommand('goal', contract.decides, '') }]
  if (!answered(plan, 'goal')) {
    const why = last?.answer === 'yes' ? 'the Goal, until or roles differ from the contract last confirmed' : 'the last goal answer is not a yes'
    return [{ field: 'goal', rule: why, next: askCommand('goal', contract.decides, '') }]
  }
  const missing = missingAcceptance(plan)
  if (missing === null) return []
  return [{
    field: 'acceptance ' + missing.id,
    rule: 'no current proof set holds the command ' + shown(missing.command),
    next: 'zhrn plan amend ' + (block.phases[0]?.name ?? '') + " --classes output --proof '<cmd>'",
  }]
}

/**
 * Refusals for a block against the block it replaces (null: the plan is new).
 * Old lines are compared as serialised bytes; the grammar has one spelling per
 * block, so equal bytes and equal records are the same thing. text is the whole
 * plan as latin1; a block with a contract cannot be judged without it.
 */
export function checkBlock(old: Block | null, next: Block, env: RuleEnv, text = ''): Refusal[] {
  const refusals: Refusal[] = []
  const slug = slugOf(env.path)
  const undo = env.undo ?? restore(env.path)
  const oldLines = new Set<string>()
  const read = text === '' ? null : readPlan(text)
  const plan = read !== null && read.ok ? read.plan : null
  if (plan === null && next.contract !== null) throw new Error('a plan with a contract is judged on its whole text')

  if (old !== null) {
    // A draft has no phases yet: it gains base and phases once, and its lane is settled by the lock (G14).
    const draft = old.phases.length === 0
    if (old.lane !== next.lane && !(draft && old.contract === null)) refusals.push({ field: 'lane', rule: 'changed from ' + old.lane + ' to ' + next.lane + '; no verb changes the lane after new', next: undo })
    if (JSON.stringify(old.contract) !== JSON.stringify(next.contract) && !(draft && old.contract === null)) {
      refusals.push({ field: 'contract', rule: 'until or roles changed; only lock writes them, once, on a plan without phases', next: undo })
    }
    if (JSON.stringify(old.base) !== JSON.stringify(next.base) && !(draft && old.base === null) && !baseWriteFromLog(old.base, next.base, text)) refusals.push({ field: 'base', rule: 'changed; only new writes base', next: undo })
    if (!draft && JSON.stringify(old.phases) !== JSON.stringify(next.phases)) refusals.push({ field: 'phases', rule: 'phase or after lines changed; only new declares them', next: undo })
    const nextLines = new Set(next.records.map((r) => serializeRecord(r)))
    for (const record of old.records) {
      const line = serializeRecord(record)
      oldLines.add(line)
      if (nextLines.has(line)) continue
      const how = record.kind === 'p' ? 'proof sets change only through amend, which appends' : 'committed lines are append-only'
      refusals.push({ field: recordLabel(record), rule: 'line changed or removed; ' + how, next: undo })
    }
  }
  // MERGE: append-only holds per side. A hand-resolved merge that drops a parent's p, v or a line (say the set that
  // superseded an approval) is refused like one that drops a committed line; the merge driver's union keeps them all.
  const parentSides = env.parents ?? (env.known.size > 0 ? [env.known] : [])
  const kept = new Set(next.records.map((r) => serializeRecord(r)))
  const reported = new Set<string>()
  for (const side of parentSides) {
    for (const line of side) {
      const held = /^([pva]): (\S+) (\d+)[ \t]/.exec(line)
      if (held === null || kept.has(line) || oldLines.has(line) || reported.has(line)) continue
      reported.add(line)
      const how = held[1] === 'p' ? 'proof sets change only through amend, which appends' : 'committed lines are append-only'
      refusals.push({ field: held[1] + ' ' + held[2] + ' ' + held[3], rule: 'line of a merge parent changed or removed; ' + how, next: undo })
    }
  }
  // When HEAD closed and the other parent abandoned, or the reverse, the result keeps HEAD's end line (dropping it is
  // refused above), so the other parent's is required only when the result has none.
  if (endLine(next) === null) {
    for (const line of new Set(parentSides.flatMap((side) => [...side]))) {
      const held = /^(close|abandon): /.exec(line)
      if (held === null || oldLines.has(line)) continue
      refusals.push({ field: held[1] ?? '', rule: 'end line of a merge parent removed; an ended plan stays ended', next: 'put it back as the last line of the block: ' + line })
    }
  }

  // Structure every verb keeps: a proof set per phase, seqs 1..n without a gap.
  for (const phase of next.phases) {
    if (currentProofSet(next, phase.name) === null) {
      refusals.push({ field: 'p ' + phase.name, rule: 'the phase declares no proof set', next: 'zhrn plan amend ' + phase.name + " --classes output --proof '<cmd>'" })
    }
    for (const kind of ['p', 'v'] as const) {
      const seqs = next.records.flatMap((r) => (r.kind === kind && r.phase === phase.name ? [r.seq] : [])).sort((a, b) => a - b)
      if (seqs.some((seq, i) => seq !== i + 1)) {
        refusals.push({ field: kind + ' ' + phase.name + ' seq', rule: 'seqs must run 1..n without a gap, found ' + seqs.join(','), next: undo })
      }
    }
  }

  for (const ask of ASKS) {
    const seqs = next.records.flatMap((r) => (r.kind === 'a' && r.ask === ask ? [r.seq] : [])).sort((a, b) => a - b)
    if (seqs.some((seq, i) => seq !== i + 1)) {
      refusals.push({ field: 'a ' + ask + ' seq', rule: 'seqs must run 1..n without a gap, found ' + seqs.join(','), next: undo })
    }
  }

  const added = next.records.filter((r) => {
    const line = serializeRecord(r)
    return !oldLines.has(line) && !env.known.has(line)
  })
  const ended = old === null ? null : endLine(old)
  if (ended !== null && added.length > 0) {
    refusals.push({ field: ended.kind, rule: 'the plan is ' + END_WORD[ended.kind] + '; no line may follow ' + ended.kind, next: undo })
  }
  const ran = new Set<string>()
  if (plan !== null) refusals.push(...contractRefusals(plan))

  const addedSet = new Set<BlockRecord>(added)

  // The current set may not repeat an earlier one of its phase that the phase's last v line, an approvable one, names,
  // when a side of the diff (the old block, or a merge parent) holds that line without the set: phaseDone matches by
  // hash, so that approval (inert below, or stale since an amend) would count for the new set unjudged. A side that
  // holds both guarded them in its own commits; an approvable line this diff adds is on no side: on the current set it
  // is judged and its proofs re-run below, and off it, it is committed by the time a later diff repeats the hash.
  // A repeat that is not the current set, or one named by a line that is not the last, is fine and stays fine: lines
  // are append-only on every side and seqs only grow, so neither can become current or last later. So is a repeat no
  // approval names. zhrn plan amend (verbs.ts) compares the current set only, so the verb can write this line.
  const sides = [oldLines, ...parentSides]
  const repeatRefusal = (record: ProofSet): Refusal | null => {
    if (currentProofSet(next, record.phase) !== record) return null
    const last = lastVLine(next, record.phase)
    const hash = proofSetHash(record)
    if (last === null || !approvable(last.verdict) || last.proofHash !== hash) return null
    const twin = next.records
      .filter((r): r is ProofSet => r.kind === 'p' && r.phase === record.phase && r.seq < record.seq && proofSetHash(r) === hash)
      .reduce<ProofSet | null>((low, r) => (low === null || r.seq < low.seq ? r : low), null)
    if (twin === null) return null
    const line = serializeRecord(record)
    const naming = serializeRecord(last)
    if (!sides.some((side) => !side.has(line) && side.has(naming))) return null
    return {
      field: recordLabel(record),
      rule: 'proof set ' + record.phase + ' ' + record.seq + ' repeats ' + record.phase + ' ' + twin.seq + ', which a committed approvable line names; a new set must differ from every approved one',
      next: undo + ', then change a proof command so that the set is new: zhrn plan amend ' + record.phase + ' --classes ' + record.classes.join(',') + " --proof '<cmd>'",
    }
  }
  // MERGE: a set one parent brings is not added, yet another parent may hold an approval naming its hash.
  for (const record of next.records) {
    if (record.kind !== 'p' || addedSet.has(record)) continue
    const repeat = repeatRefusal(record)
    if (repeat !== null) refusals.push(repeat)
  }

  for (const record of added) {
    const sha = isEndLine(record) || record.kind === 'a' ? record.sha : record.kind === 'v' ? record.judgedSha : null
    if (sha !== null && next.base !== null && sha.length !== next.base.sha.length) {
      refusals.push({ field: recordLabel(record), rule: 'commit id must match the plan base object format', next: undo })
      continue
    }
    if (record.kind === 'a') {
      if (next.contract !== null && !mayAnswer(next.contract, record.ask, record.by)) {
        refusals.push({ field: recordLabel(record), rule: record.by + ' may not answer ' + record.ask + ' with until ' + next.contract.until, next: undo })
      }
      continue
    }
    if (record.kind === 'close') {
      refusals.push(...closeRefusals(next))
      const problem = plan === null ? null : closeProblem(plan, slug, (from, to) => env.diffPaths?.(from, to) ?? null)
      if (problem !== null) refusals.push({ field: 'close', rule: problem, next: 'zhrn plan next --plan ' + slug })
      continue
    }
    if (record.kind === 'p') {
      const repeat = repeatRefusal(record)
      if (repeat !== null) refusals.push(repeat)
      continue
    }
    if (record.kind !== 'v' || record.verdict === 'BLOCKED' || record.verdict === 'UNBLOCKED') continue
    const field = recordLabel(record)
    if (next.base === null) {
      refusals.push({ field: 'base', rule: 'a gate needs base: <sha> rc=<n>, which new or base writes', next: 'zhrn plan base --plan ' + slug })
      continue
    }
    // The highest-seq set with that hash: seq decides which set a line names, never file position.
    const set = next.records
      .filter((r): r is ProofSet => r.kind === 'p' && r.phase === record.phase && proofSetHash(r) === record.proofHash)
      .reduce<ProofSet | null>((high, r) => (high === null || r.seq > high.seq ? r : high), null)
    if (set === null) {
      refusals.push({ field, rule: 'proof hash ' + record.proofHash + ' names no proof set of phase ' + record.phase, next: gateCommand(record.phase, next.lane) })
      continue
    }
    // A verb gates the current proof set only: an approvable line naming a superseded one is stale on arrival.
    const current = currentProofSet(next, record.phase)
    if (approvable(record.verdict) && current !== null && proofSetHash(current) !== record.proofHash) {
      // Refused when a committed set (or a merge parent's) supersedes the one it names. Superseded only by sets this
      // diff adds (a range sees every commit's lines at once), the line is inert: not refused, not judged, its proofs
      // not re-run (they may pin a tree the range has left). It can never count: once it is committed, no diff and
      // no merge may make a set that repeats the hash it names current while it is the last v line (repeatRefusal),
      // and none may drop the set that superseded it (append-only on every side), so phaseDone finds no current set
      // under it. Seq and added-or-not decide this, never file position.
      if (!next.records.some((r) => r.kind === 'p' && r.phase === record.phase && r.seq > set.seq && !addedSet.has(r))) continue
      refusals.push({
        field,
        rule: 'proof hash ' + record.proofHash + ' names proof set ' + record.phase + ' ' + set.seq + ', superseded by ' + record.phase + ' ' + current.seq + '; an approvable line judges the current set',
        next: gateCommand(record.phase, next.lane),
      })
      continue
    }
    const lane = env.effectiveLane(next.lane)
    const judged = judgeRefusal(record, lane, env, next.lane)
    if (judged !== null) {
      refusals.push(judged)
      continue
    }
    if (!approvable(record.verdict)) continue
    // after: the verb's done rule (G1) on the new state, so a later REQUEST_CHANGES or an amend reopens the phase.
    const waiting = (next.phases.find((p) => p.name === record.phase)?.after ?? []).find((name) => !phaseDone(next, name))
    if (waiting !== undefined) {
      refusals.push({ field, rule: 'after: phase ' + waiting + ' is not done (its last v line must be approvable on its current proof set)', next: gateCommand(waiting, next.lane) })
      continue
    }
    const missing = REQUIRED_CLASSES[lane].filter((c) => !set.classes.includes(c))
    if (missing.length > 0) {
      refusals.push({
        field,
        rule: 'R4: lane ' + lane + ' requires proof classes ' + REQUIRED_CLASSES[lane].join(',') + '; missing ' + missing.join(','),
        next: 'zhrn plan amend ' + record.phase + ' --classes ' + REQUIRED_CLASSES[lane].join(',') + " --proof '<cmd>'",
      })
      continue
    }
    const policy = policyRefusal(field, record.phase, lane, set.classes, set.proofs, env)
    if (policy !== null) {
      refusals.push(policy)
      continue
    }
    const key = record.phase + ' ' + record.proofHash
    if (ran.has(key)) continue
    ran.add(key)
    refusals.push(...proofRefusals(field, set.proofs, env, 'fix what the proof shows, then git commit'))
  }

  if (env.path.startsWith(COMPLETED_PLANS_DIR + '/')) {
    // close reads active plans only, so a plan already moved goes back first.
    const active = ACTIVE_PLANS_DIR + '/' + slug + '.md'
    const close = 'zhrn plan close --plan ' + slug
    const back = env.activeCopy ? [env.drop ?? undo] : ['mkdir -p ' + ACTIVE_PLANS_DIR, 'git mv ' + env.path + ' ' + active]
    if (endLine(next) === null) refusals.push({ field: 'close', rule: 'a plan under completed/ needs a close or abandon line', next: [...back, close, 'mkdir -p ' + COMPLETED_PLANS_DIR, 'git mv ' + active + ' ' + env.path].join(', then ') })
    else if (env.activeCopy) {
      refusals.push({ field: 'path', rule: 'the plan exists under active/ and completed/; ending a plan moves it, never copies it', next: 'git rm --cached ' + ACTIVE_PLANS_DIR + '/' + slug + '.md' })
    }
  }
  return refusals.map((r) => ({ ...r, field: slug + ' ' + r.field }))
}

// ── Git side ────────────────────────────────────────────────────────────────

const PLAN_PATH = new RegExp('^' + PLANS_DIR.replace(/\./g, '\\.') + '/(active|completed)/(?!README\\.md$)[^/]+\\.md$')
const INDEX = ':'

interface ChangedPlan {
  path: string
  /** Rename source, when git detected one. */
  from: string | null
  /** git's status letter: A, C, M, R or T. */
  status: string
  /** Not a regular file on one side (a symlink or a gitlink): never followed. */
  special: boolean
}

class GitFailure extends Error {}

function gitOut(deps: GuardDeps, args: string[]): string {
  const result = deps.git(args)
  if (result.code !== 0) throw new GitFailure('git ' + args.join(' ') + ' exited ' + result.code)
  return result.stdout
}

function resolves(deps: GuardDeps, rev: string): string | null {
  const result = deps.git(['rev-parse', '--verify', '--quiet', rev])
  return result.code === 0 ? result.stdout.trim() : null
}

interface Changes {
  /** Plans added, copied, modified or renamed. */
  plans: ChangedPlan[]
  /** Plans deleted. */
  deleted: string[]
  /** Every path the diff touches, both sides of a rename. */
  paths: string[]
}

/** One git diff between base and head (":" is the index): the changed plans and all touched paths. */
function changes(deps: GuardDeps, base: string, head: string): Changes {
  const range = head === INDEX ? ['--cached'] : [base, head]
  // --raw: the modes as well, so a typechange (T) or a symlink plan is never read through.
  const out = gitOut(deps, ['diff', ...range, '--raw', '-z', '-M', '--no-relative'])
  const fields = out.split('\0')
  const plans: ChangedPlan[] = []
  const deleted: string[] = []
  const paths: string[] = []
  for (let i = 0; i + 1 < fields.length; ) {
    // ":<old mode> <new mode> <old sha> <new sha> <status>"
    const head = (fields[i] ?? '').replace(/^:/, '').split(' ')
    const status = head[4] ?? ''
    const regular = (mode: string | undefined): boolean => mode === '000000' || mode === '100644' || mode === '100755'
    const renamed = status.startsWith('R') || status.startsWith('C')
    const source = fields[i + 1] ?? ''
    const path = fields[i + (renamed ? 2 : 1)] ?? ''
    paths.push(source)
    if (renamed) paths.push(path)
    if (/^[ACMRT]/.test(status) && PLAN_PATH.test(path)) {
      plans.push({ path, from: status.startsWith('R') && source.startsWith(PLANS_DIR + '/') ? source : null, status: status.slice(0, 1), special: !regular(head[0]) || !regular(head[1]) })
    } else if (status.startsWith('D') && PLAN_PATH.test(path)) {
      deleted.push(path)
    } else if (status.startsWith('R') && PLAN_PATH.test(source)) {
      // Renamed out of the plans: the plan is gone from where the guard reads it, so it is a deletion.
      deleted.push(source)
    }
    i += renamed ? 3 : 2
  }
  return { plans, deleted, paths }
}

/** latin1 for a plan, one character per byte: the contract hash covers the file's bytes, and UTF-8 decoding makes different bad bytes equal. */
async function readBlob(deps: GuardDeps, rev: string, path: string, encoding: 'utf8' | 'latin1' = 'utf8'): Promise<string | null> {
  if (deps.reader !== undefined) {
    const bytes = rev === INDEX ? await deps.reader.readIndexFile(path) : await deps.reader.readAt(rev, path)
    return bytes === null ? null : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(encoding)
  }
  const result = deps.git(['show', (rev === INDEX ? '' : rev) + ':' + path])
  return result.code === 0 ? (encoding === 'utf8' ? result.stdout : Buffer.from(result.stdout).toString(encoding)) : null
}

/** The plan on the old side: same path, else its rename source, else its active/ predecessor. */
async function oldPlace(deps: GuardDeps, base: string, plan: ChangedPlan, encoding: 'utf8' | 'latin1' = 'utf8'): Promise<{ path: string; text: string } | null> {
  const active = plan.path.startsWith(COMPLETED_PLANS_DIR + '/') ? ACTIVE_PLANS_DIR + plan.path.slice(COMPLETED_PLANS_DIR.length) : null
  for (const path of [plan.path, plan.from, active]) {
    const text = path === null ? null : await readBlob(deps, base, path, encoding)
    if (path !== null && text !== null) return { path, text }
  }
  return null
}

async function readOld(deps: GuardDeps, base: string, plan: ChangedPlan, encoding: 'utf8' | 'latin1' = 'utf8'): Promise<string | null> {
  return (await oldPlace(deps, base, plan, encoding))?.text ?? null
}

/**
 * The branch a staged commit forks from: ZHRN_DEFAULT_BRANCH, else origin/HEAD,
 * origin/master or origin/main; null when none resolves (the caller fails closed).
 */
async function defaultBranch(deps: GuardDeps, ctx: PlanContext): Promise<string | null> {
  const named = ctx.env['ZHRN_DEFAULT_BRANCH']
  if (named !== undefined && named !== '') return resolves(deps, named + '^{commit}') === null ? null : named
  for (const name of ['HEAD', 'master', 'main']) {
    if (deps.reader === undefined) {
      if (resolves(deps, 'origin/' + name + '^{commit}') !== null) return 'origin/' + name
      continue
    }
    const ref = 'refs/remotes/origin/' + name
    // A ref the disk shows absent is not asked for: the reader would spawn git to confirm it.
    if (deps.hasRef?.(ref) === false) continue
    if ((await deps.reader.resolve(ref)) !== null) return ref
  }
  return null
}

/** lowerIsFork: lower is merge-base(default, upper), so an ancestor of upper. */
function judgedShaInRange(deps: GuardDeps, given: string, lower: string | null, upper: string, lowerIsFork: boolean): boolean {
  // A full sha of the repo's object length goes straight to merge-base, which fails on anything that is not a commit.
  const sha = FULL_SHA.test(given) && given.length === upper.length ? given : resolves(deps, given + '^{commit}')
  if (sha === null) return false
  // upper itself: an ancestor of the fork below it only when it is the fork.
  if (lowerIsFork && sha === upper && sha !== lower) return true
  const ancestor = (a: string, b: string): boolean => a === b || deps.git(['merge-base', '--is-ancestor', a, b]).code === 0
  if (ancestor(sha, upper)) {
    if (lower === null || sha === lower || !ancestor(sha, lower)) return true
  }
  if (lower === null) return false
  // A rebase rewrites the judged commit; the verdict carries over on an equal patch-id.
  const patchId = (diff: string): string[] =>
    deps.git(['patch-id', '--stable'], diff).stdout.split('\n').map((l) => l.split(' ')[0] ?? '').filter((id) => id !== '')
  const own = patchId(deps.git(['show', '--no-color', '--no-ext-diff', sha]).stdout)[0]
  if (own === undefined) return false
  return patchId(deps.git(['log', '-p', '--no-merges', '--no-color', '--no-ext-diff', lower + '..' + upper]).stdout).includes(own)
}

/** The judge names of a models.json text; one that does not parse lists none. */
function judgesOf(models: string): string[] {
  try {
    const { judges } = JSON.parse(models) as { judges?: unknown }
    return Array.isArray(judges) ? judges.filter((j): j is string => typeof j === 'string' && /^[A-Za-z0-9._-]+$/.test(j)) : []
  } catch {
    return []
  }
}

/** The judges built into this binary from the zhrn repository's models.json: the list a repository without its own models.json at the base judges against. */
export const BUILTIN_JUDGES: readonly string[] = judgesOf(JSON.stringify({ judges: builtinModels.judges }))

// R8: models.json at the base replaces the built-in judges, so one that lists none can only be fixed by editing it.
const JUDGES_EDIT = 'add "judges": ["' + BUILTIN_JUDGES.join('", "') + '"] (the built-in judges, or your own) to models.json and merge it to the default branch'

/** The judges at a range base: its models.json, else the built-in list only when the file is provably absent there (an unreadable one fails closed). */
export function judgesAtBase(models: string | null, absent: boolean): string[] {
  if (models !== null) return judgesOf(models)
  return absent ? [...BUILTIN_JUDGES] : []
}

/** Whether rev's tree resolves and holds no models.json; a tree read alone, so a missing blob does not count. */
function absentAt(deps: GuardDeps, rev: string, models: string | null): boolean {
  if (models !== null) return false
  const listed = deps.git(['ls-tree', '--name-only', rev, '--', 'models.json'])
  return listed.code === 0 && listed.stdout.trim() === ''
}

function lazy<T>(make: () => T): () => T {
  let made = false
  let value: T | undefined
  return () => {
    if (!made) {
      value = make()
      made = true
    }
    return value as T
  }
}

function printRefusals(ctx: PlanContext, refusals: Refusal[]): void {
  for (const r of refusals) ctx.stderr('refused: ' + r.field + ': ' + r.rule + '; next: ' + r.next + '\n')
}

/**
 * What the lane and judge rules read from git; built once, and only when a plan adds a judged line.
 * Each read waits for the rule that needs it: the changed paths for a lane below high-risk, the
 * judge range for a high-risk or mode-full line (prepare runs before the rules ask for it).
 */
interface Gate {
  /** Null: no range resolves, which judges at high-risk (R6, fail closed). */
  lanePaths(): string[] | null
  /** No default branch resolved (staged only): the lane is raised for that, not for a path. */
  noDefault: boolean
  globs: string[]
  /** R6: Review-exempt globs, unioned over base and head AGENTS.md. */
  exempt: string[]
  prepare(): Promise<void>
  judgeRange(): JudgeRange | string
  /** POLICY: the domains of the policy at the base that lanePaths match, or why it cannot tell. */
  policy(): Promise<PolicyDomain[] | string>
}

/** The text of an owner decision line, which zhrn plan log writes as "owner <date>: ...". */
const OWNER_TEXT = /^owner \d{4}-\d{2}-\d{2}:\s*(.*)$/

/**
 * The owner text, trimmed, as whitespace- or backtick-delimited tokens, one trailing period dropped. An approval
 * is the whole text, so words before "approve" or after the phrase never approve.
 */
function ownerTokens(entry: LogEntry): string[] {
  const text = OWNER_TEXT.exec(headLine(entry.text))?.[1] ?? ''
  return text.trim().replace(/\.$/, '').split(/[\s`]+/).filter((t) => t !== '')
}

/** A removal that tightens: the head of the same list holds <prefix>/**, <prefix> has no glob, extglob or brace metacharacter ([ ] * ? ! + @ ( ) { } |), and glob starts with <prefix>/. */
function broaderIn(list: string[], glob: string): boolean {
  return list.some((g) => g !== glob && g.endsWith('/**') && !/[[\]*?!+@(){}|]/.test(g.slice(0, -3)) && glob.startsWith(g.slice(0, -2)))
}

/**
 * R6 SELF-GRANT: a change that widens AGENTS.md's review exemptions needs the owner's approval of each
 * glob, as a decision line added to a plan's ## Log in the same diff:
 *   a glob added to Review-exempt paths      "approve Review-exempt <glob>"
 *   a glob removed from High-risk paths      "approve removing <glob> from High-risk paths"
 *   a glob removed from Always-review paths  "approve removing <glob> from Always-review paths"
 * The phrase is the whole owner text after "owner <date>:", one phrase per line, with <glob> a whole
 * whitespace- or backtick-delimited token equal to the glob and one trailing period (then any whitespace) allowed; nothing
 * else approves. A High-risk line that goes from absent or empty to non-empty ends the fallback to
 * Always-review, so each base Always-review glob the new list omits counts as removed from High-risk.
 * A removal that tightens needs no line: a glob whose same list now holds a strictly broader
 * <prefix>/** (scripts/ci/** -> scripts/**), <prefix> free of [ ] * ? ! + @ ( ) { } |. Moving a glob from
 * Always-review to High-risk is a removal: zhrn check risk reads only Always-review.
 * The line is declared, not proven: it says who approved, and the guard checks it is there. Read only
 * when the diff touches AGENTS.md. An AGENTS.md absent at the base widens nothing, so a first add
 * passes; the limit: a staged delete then re-add passes the re-add, while a range guard still
 * compares the base and head across both.
 */
/** Whether an owner decision line this diff adds to a plan ## Log is exactly the phrase (see ownerTokens). */
async function ownerApprovals(deps: GuardDeps, base: string, head: string, plans: ChangedPlan[]): Promise<(phrase: string[]) => boolean> {
  const texts: string[][] = []
  for (const plan of plans) {
    const old = new Set(firstLog((await readOld(deps, base, plan)) ?? '').map((entry) => headLine(entry.raw)))
    for (const entry of firstLog((await readBlob(deps, head, plan.path)) ?? '')) {
      if (entry.kind === 'decision' && !old.has(headLine(entry.raw))) texts.push(ownerTokens(entry))
    }
  }
  return (phrase) => texts.some((t) => t.length === phrase.length && phrase.every((word, i) => t[i] === word))
}

async function policyWidening(deps: GuardDeps, base: string, head: string, plans: ChangedPlan[]): Promise<Refusal[]> {
  const baseText = await readBlob(deps, base, 'AGENTS.md')
  if (baseText === null) return []
  const before = pathLists(baseText)
  const after = pathLists((await readBlob(deps, head, 'AGENTS.md')) ?? '')
  const approved = await ownerApprovals(deps, base, head, plans)
  const refusals: Refusal[] = []
  for (const glob of new Set(after['Review-exempt'].filter((g) => !before['Review-exempt'].includes(g)))) {
    const phrase = ['approve', 'Review-exempt', glob]
    if (approved(phrase)) continue
    refusals.push({
      field: 'AGENTS.md Review-exempt',
      rule: 'R6 SELF-GRANT: adds ' + glob + ' to Review-exempt paths without an owner decision line "' + phrase.join(' ') + '" in a plan ## Log in the same change',
      next: 'drop ' + glob + ' from AGENTS.md, or the owner runs zhrn plan log <phase> decision "owner <date>: ' + phrase.join(' ') + '" in this change',
    })
  }
  const fallbackEnds = before['High-risk'].length === 0 && after['High-risk'].length > 0
  for (const list of ['High-risk', 'Always-review'] as const) {
    const was = list === 'High-risk' && fallbackEnds ? before['Always-review'] : before[list]
    for (const glob of new Set(was.filter((g) => !after[list].includes(g)))) {
      if (broaderIn(after[list], glob)) continue
      const phrase = ['approve', 'removing', glob, 'from', list, 'paths']
      if (approved(phrase)) continue
      refusals.push({
        field: 'AGENTS.md ' + list,
        rule: 'R6 SELF-GRANT: removes ' + glob + ' from ' + list + ' paths without an owner decision line "' + phrase.join(' ') + '" in a plan ## Log in the same change',
        next: 'restore ' + glob + ' to ' + list + ' paths in AGENTS.md, or the owner runs zhrn plan log <phase> decision "owner <date>: ' + phrase.join(' ') + '" in this change',
      })
    }
  }
  return refusals
}

/**
 * POLICY WEAKEN: a change to .monows/proof-policy.json that takes something away from a domain of the base needs
 * the owner's approval of that part, as a decision line added to a plan ## Log in the same diff (the R6
 * SELF-GRANT line format). policyLosses names the parts; the phrase is one of:
 *   "approve removing <name> from .monows/proof-policy.json"               the whole domain
 *   "approve removing <name> glob <glob> from .monows/proof-policy.json"
 *   "approve removing <name> class <class> from .monows/proof-policy.json" the class moved earlier
 *   "approve removing <name> check <n> from .monows/proof-policy.json"     the base's n-th check, dropped or edited
 *   "approve removing the version 1 rules from .monows/proof-policy.json"  a version 1 base left with no domain
 * A deleted or renamed file removes every domain. A head that does not parse is refused. The rules of a version 1 base are not
 * read, so a version 2 with any domain replaces them without a line. A base glob the matcher refuses needs no line, the rest of its
 * domain does. With no file, or no other parse, there is nothing to compare: a first policy and a repair pass; gates there stay refused.
 */
async function policyWeakening(deps: GuardDeps, base: string, head: string, plans: ChangedPlan[]): Promise<Refusal[]> {
  const baseText = await readBlob(deps, base, POLICY_FILE)
  const before = baseText === null ? [] : parseProofPolicy(baseText, true)
  const headText = await readBlob(deps, head, POLICY_FILE)
  const after = headText === null ? [] : parseProofPolicy(headText)
  if (typeof after === 'string') {
    return [{ field: POLICY_FILE, rule: 'POLICY: the new ' + POLICY_FILE + ' does not parse: ' + after, next: 'write it as ' + POLICY_SHAPE }]
  }
  const losses = typeof before !== 'string' ? policyLosses(before, after) : before === VERSION_1 && after.length === 0 ? [{ part: 'the version 1 rules' }] : []
  if (losses.length === 0) return []
  const approved = await ownerApprovals(deps, base, head, plans)
  const refusals: Refusal[] = []
  for (const { part, was } of losses) {
    const phrase = 'approve removing ' + part + ' from ' + POLICY_FILE
    if (approved(phrase.split(/[\s`]+/))) continue
    refusals.push({
      field: POLICY_FILE,
      rule: 'POLICY WEAKEN: removes ' + part + (was === undefined ? '' : ' (' + was + ')') + ' without an owner decision line "' + phrase + '" in a plan ## Log in the same change',
      next: (before === VERSION_1 ? 'write them as version 2 domains' : 'restore ' + part) + ' in ' + POLICY_FILE + ', or the owner runs zhrn plan log <phase> decision "owner <date>: ' + phrase + '" in this change',
    })
  }
  return refusals
}

/**
 * POLICY: the domains at rev; null when the file is absent there (no requirement), a problem when it cannot be
 * read or does not parse (fail closed). With that reader, null is git's "no such blob or revision"
 * and a failed read throws; without it, git ls-tree tells absent from unreadable.
 */
async function policyAt(deps: GuardDeps, rev: string): Promise<PolicyDomain[] | string | null> {
  let text: string | null
  if (deps.reader !== undefined) {
    try {
      const bytes = await deps.reader.readAt(rev, POLICY_FILE)
      if (bytes === null) return null
      text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')
    } catch (e) {
      return POLICY_FILE + ' cannot be read at ' + rev.slice(0, 12) + ' (' + (e instanceof Error ? e.message : String(e)) + ')'
    }
  } else {
    const listed = deps.git(['ls-tree', '--name-only', rev, '--', POLICY_FILE])
    if (listed.code !== 0) return resolves(deps, rev + '^{tree}') === null ? null : POLICY_FILE + ' cannot be read at ' + rev.slice(0, 12)
    if (listed.stdout.trim() === '') return null
    text = await readBlob(deps, rev, POLICY_FILE)
    if (text === null) return POLICY_FILE + ' cannot be read at ' + rev.slice(0, 12)
  }
  const domains = parseProofPolicy(text)
  return typeof domains === 'string' ? POLICY_FILE + ' at ' + rev.slice(0, 12) + ' does not parse: ' + domains : domains
}

/** The refusal of a side whose format version this zhrn does not know, else null; where names the side. */
function unknownVersion(slug: string, read: ReturnType<typeof readPlan> | null, where: string): Refusal | null {
  if (read === null || read.ok || read.reason !== 'unsupported') return null
  return { field: slug + ' ' + read.field, rule: 'line ' + read.line + where + ': ' + read.rule, next: 'zhrn --version, then install the zhrn release that wrote this plan' }
}

/** The first line of an old Validation, blocked or decision entry that body no longer holds byte for byte; null when all are there. Both as latin1. */
function lostHistory(oldText: string, body: string): string | null {
  const before = readBody(oldText, 0)
  const after = readBody(body, 0)
  const validation = new Set(after.validation().map((entry) => entry.raw))
  const log = new Set(after.log().map((entry) => entry.raw))
  const lost =
    before.validation().find((entry) => !validation.has(entry.raw)) ??
    before.log().find((entry) => /(^- \S+ | \xe2\x80\x94 )(blocked|decision)([\s:(]|$)/.test(firstLine(entry.raw)) && !log.has(entry.raw))
  return lost === undefined ? null : firstLine(lost.raw)
}

/** Every path of the working tree that differs from HEAD, untracked files included. */
function uncommitted(deps: GuardDeps): string[] {
  const out = gitOut(deps, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all'])
  return out.split('\0').filter((entry) => entry !== '').map((entry) => entry.slice(3))
}

/**
 * COVERED: the checks of every policy domain the diff touches (coveredDomains), with or without a plan. They run on
 * the checked-out tree, so that tree must hold the head and no uncommitted change to covered code. `run` keeps each
 * result, so a plan proof that is the same command does not run twice. All of them together stop at PROOF_LIMIT_MS.
 */
async function coveredRefusals(base: string, head: string, paths: string[], ctx: PlanContext, deps: GuardDeps, skipProofs: boolean, run: (command: string, limitMs: number) => ProofResult): Promise<Refusal[]> {
  if (paths.length === 0) return []
  const headText = await readBlob(deps, head, POLICY_FILE)
  const after = headText === null ? [] : parseProofPolicy(headText)
  if (typeof after === 'string') {
    // A diff that wrote it is refused by policyWeakening, and one commit cannot repair an older one.
    if (head === INDEX || paths.includes(POLICY_FILE)) return []
    return [{ field: POLICY_FILE, rule: 'COVERED: it does not parse, so no check can run (failed closed): ' + after, next: 'write it as ' + POLICY_SHAPE }]
  }
  if (after.length === 0) return []
  const baseText = await readBlob(deps, base, POLICY_FILE)
  const before = baseText === null ? [] : parseProofPolicy(baseText)
  const domains = coveredDomains(typeof before === 'string' ? [] : before, after, paths)
  if (domains.length === 0) return []
  if (head === INDEX || skipProofs) {
    const why = head === INDEX ? 'not run at commit time' : 'not rerun (--no-proofs)'
    for (const d of domains) for (const c of d.checks) ctx.stdout('covered: ' + d.name + ': ' + why + ', zhrn plan guard --range in CI runs it: ' + c + '\n')
    return []
  }
  const at = resolves(deps, head + '^{commit}')
  if (at === null || deps.git(['merge-base', '--is-ancestor', at, 'HEAD']).code !== 0) {
    return [{ field: 'covered ' + domains.map((d) => d.name).join(', '), rule: 'COVERED: the checks run on the checked-out tree, which does not hold ' + head, next: 'git checkout ' + head + ', then run the guard again' }]
  }
  // On a pull request CI tests the merge result, so the commit that ran is HEAD.
  const ran = resolves(deps, 'HEAD^{commit}') ?? at
  const where = ran.slice(0, 12) + (ran === at ? '' : ' (holds ' + at.slice(0, 12) + ')')
  const refusals: Refusal[] = []
  const dirty = uncommitted(deps)
  const end = Date.now() + PROOF_LIMIT_MS
  for (const domain of domains) {
    const field = 'covered ' + domain.name
    const loose = dirty.find((path) => covers(domain.globs, path))
    if (loose !== undefined) {
      refusals.push({ field, rule: 'COVERED: ' + loose + ' has an uncommitted change, so the checks would not judge the range', next: 'commit it or git stash push -u -- ' + loose })
      continue
    }
    for (const command of domain.checks) {
      const start = Date.now()
      const result = start < end ? run(command, end - start) : null
      const seconds = ((Date.now() - start) / 1000).toFixed(1)
      ctx.stdout('covered: ' + domain.name + ': ' + (result === null ? 'not run' : 'exit ' + result.code + ' in ' + seconds + ' s') + ' at ' + where + ': ' + command + '\n')
      const late = result === null || Date.now() >= end
      if (result?.code === 0 && !late) continue
      const tail = (result?.output ?? '').trimEnd().split('\n').slice(-6).join(' | ').slice(-600)
      refusals.push({
        field,
        rule: 'COVERED: ' + (late ? 'the checks of all touched domains stop after ' + PROOF_LIMIT_MS / 1000 + ' s; not passed: ' : 'check exited ' + result.code + ': ') + command + (tail === '' ? '' : ' (' + tail + ')'),
        next: tail.includes('formal: tool missing') ? 'install the checker here (in CI: a step before the guard), then run the guard again' : 'fix the code and commit it, then zhrn plan guard --range ' + base + '..HEAD',
      })
    }
  }
  return refusals
}

async function guardDiff(base: string, head: string, parents: string[], ctx: PlanContext, deps: GuardDeps, skipProofs = false): Promise<number> {
  const changed = changes(deps, base, head)
  const plans = changed.plans
  const refusals: Refusal[] = changed.paths.includes('AGENTS.md') ? await policyWidening(deps, base, head, plans) : []
  if (changed.paths.includes(POLICY_FILE)) refusals.push(...(await policyWeakening(deps, base, head, plans)))
  const results = new Map<string, ProofResult>()
  const run = (command: string, limitMs?: number): ProofResult => {
    const result = results.get(command) ?? deps.runProof(command, limitMs)
    results.set(command, result)
    return result
  }
  refusals.push(...(await coveredRefusals(base, head, changed.paths, ctx, deps, skipProofs, run)))
  if (plans.length === 0 && changed.deleted.length === 0) {
    printRefusals(ctx, refusals)
    return refusals.length === 0 ? EXIT.OK : EXIT.REFUSED
  }
  const staged = head === INDEX
  const none = 'no judge range resolves for ' + base + '..' + (staged ? 'index' : head)
  const noFork = 'no default branch resolves (origin/HEAD, origin/master, origin/main; or name one in ZHRN_DEFAULT_BRANCH), so no judge range for HEAD..index'

  const buildGate = async (): Promise<Gate> => {
    const policies = [(await readBlob(deps, base, 'AGENTS.md')) ?? '', (await readBlob(deps, head, 'AGENTS.md')) ?? '']
    const globs = reviewGlobs(policies)
    const exempt = exemptGlobs(policies)
    if (!staged) {
      const models = await readBlob(deps, base, 'models.json')
      const judgeRange = lazy((): JudgeRange | string => {
        const upper = resolves(deps, head + '^{commit}')
        if (upper === null) return none
        const lower = resolves(deps, base + '^{commit}')
        if (lower === null && resolves(deps, base + '^{tree}') === null) return none
        return { lower, upper, allow: judgesAtBase(models, absentAt(deps, base, models)), inRange: (sha) => judgedShaInRange(deps, sha, lower, upper, false) }
      })
      const policy = lazy(async (): Promise<PolicyDomain[] | string> => {
        const domains = await policyAt(deps, base)
        return domains === null ? [] : typeof domains === 'string' ? domains : matchedDomains(domains, changed.paths)
      })
      return { lanePaths: () => changed.paths, noDefault: false, globs, exempt, prepare: async () => {}, judgeRange, policy }
    }
    // As in the hook (merge-base || return 1): no default branch or no fork point means
    // no range, so the lane is high-risk and the judge range is unresolved.
    const from = await defaultBranch(deps, ctx)
    const lanePaths = lazy((): string[] | null => {
      // R6: staged paths plus every path since the fork; A...HEAD diffs from merge-base(A, HEAD).
      const since = from === null ? null : pathsSinceFork(deps, from)
      if (since !== null) return [...changed.paths, ...since]
      ctx.stderr(from === null ? 'warning: R6: no default branch resolves (push to origin, or set ZHRN_DEFAULT_BRANCH); judging at high-risk (fail closed)\n' : 'warning: R6: no changed-path range since the default branch; judging at high-risk (fail closed)\n')
      return null
    })
    let range: JudgeRange | string = from === null ? noFork : none
    const forkPoint = lazy(async (): Promise<string | null> => {
      if (from === null) return null
      if (deps.reader !== undefined) {
        try {
          return await deps.reader.mergeBase(from, 'HEAD')
        } catch {
          return null // git failed: no fork point, as merge-base || return 1
        }
      }
      const fork = deps.git(['merge-base', from, 'HEAD'])
      return fork.code === 0 ? fork.stdout.trim() : null
    })
    // POLICY at the fork point, as models.json. No fork point: no requirement here, since every approvable line
    // is then refused already (the lane is high-risk, so R3 refuses same-session and R8 finds no judge range).
    const policy = lazy(async (): Promise<PolicyDomain[] | string> => {
      const lower = await forkPoint()
      const domains = lower === null ? null : await policyAt(deps, lower)
      return domains === null ? [] : typeof domains === 'string' ? domains : matchedDomains(domains, domains.length === 0 ? [] : lanePaths())
    })
    const prepare = lazy(async (): Promise<void> => {
      if (from === null) return
      const upper = deps.reader === undefined ? resolves(deps, 'HEAD^{commit}') : await deps.reader.resolve('HEAD')
      const lower = await forkPoint()
      if (upper === null || lower === null) return
      const models = await readBlob(deps, lower, 'models.json')
      range = { lower, upper, allow: judgesAtBase(models, absentAt(deps, lower, models)), inRange: (sha) => judgedShaInRange(deps, sha, lower, upper, true) }
    })
    return { lanePaths, noDefault: from === null, globs, exempt, prepare, judgeRange: () => range, policy }
  }
  let gate: Gate | null = null

  // MERGE: lines a merge parent already holds were guarded on that side.
  const mergeParents = lazy((): string[] => {
    if (!staged) return []
    if (parents.length > 0) return parents
    let file: string
    const dir = deps.gitDir?.() ?? null
    if (dir !== null) file = join(dir, 'MERGE_HEAD')
    else {
      const path = deps.git(['rev-parse', '--git-path', 'MERGE_HEAD'])
      if (path.code !== 0) return []
      file = isAbsolute(path.stdout.trim()) ? path.stdout.trim() : join(ctx.cwd, path.stdout.trim())
    }
    const text = deps.readFile(file)
    return text === null ? [] : text.split('\n').filter((l) => l.trim() !== '')
  })

  // A deleted plan with history is a removed block; the close move (completed/<slug>.md on the new side) is not.
  for (const path of changed.deleted) {
    const slug = slugOf(path)
    // The close move only: completed/<slug>.md arrives in this same diff, added or renamed from this
    // very path; a rename from another plan would carry that plan's lines in place of these.
    const completed = COMPLETED_PLANS_DIR + '/' + slug + '.md'
    if (path.startsWith(ACTIVE_PLANS_DIR + '/') && plans.some((p) => p.path === completed && (p.status === 'A' || (p.status === 'R' && p.from === path)))) continue
    const oldText = await readBlob(deps, base, path, 'latin1')
    if (oldText === null) continue
    const oldPlan = readPlan(oldText)
    const unknown = unknownVersion(slug, oldPlan, ' of the deleted plan')
    if (unknown !== null) {
      refusals.push(unknown)
    } else if (oldPlan.ok || (oldPlan.reason === 'absent' && readBody(oldText, 0).validation().length > 0)) {
      // git stash refuses a path git rm or git mv already took out of the index; checkout puts it back.
      refusals.push({ field: slug + ' block', rule: 'the plan was deleted; its committed lines are append-only', next: 'git checkout HEAD -- ' + path })
    }
  }
  const dropped = (path: string): string => (staged ? restore(path) : 'git rm -q ' + path)
  /** Steps that put an old plan back as the base holds it, then migrate it where migrate can read it. fix: a step for the owner between the two; null: it has a block. */
  const back = async (plan: ChangedPlan, fix: string | null = ''): Promise<string> => {
    const drop = dropped(plan.path)
    const was = (await oldPlace(deps, base, plan))?.path
    if (was === undefined) return drop
    // git stash does not touch what a range already holds as commits.
    const undo = staged ? restore(was) : 'git checkout ' + base + ' -- ' + was
    const steps = was === plan.path ? [undo]
      : (await readBlob(deps, head, was)) !== null ? [drop]
      : ['mkdir -p ' + dirname(was), 'git mv ' + plan.path + ' ' + was, undo]
    return steps.join(', then ') + (fix !== null && was.startsWith(ACTIVE_PLANS_DIR + '/') ? fix + ', then zhrn plan migrate --plan ' + slugOf(was) : '')
  }
  for (const plan of plans) {
    const slug = slugOf(plan.path)
    if (plan.special) {
      refusals.push({ field: slug + ' block', rule: 'a plan is a regular file; this diff makes it, or changes it from, a symlink or gitlink (status ' + plan.status + ')', next: restore(plan.path) })
      continue
    }
    // An emptied plan is judged, not skipped: against a block or Validation entries it is a removal.
    const text = await readBlob(deps, head, plan.path, 'latin1')
    if (text === null) continue
    const oldText = await readOld(deps, base, plan, 'latin1')
    const parsed = readPlan(text)
    const oldPlan = oldText === null ? null : readPlan(oldText)
    const unknown = unknownVersion(slug, parsed, '') ?? unknownVersion(slug, oldPlan, ' of the committed plan')
    if (unknown !== null) {
      refusals.push(unknown)
      continue
    }
    let oldBlock = oldPlan !== null && oldPlan.ok ? oldPlan.plan.block : null
    // migrate in place: the block migrate builds from the old text stands in as the old side, so a
    // byte-identical migrate adds nothing and any other line, field or close is judged as usual.
    const gainsBlock = parsed.ok && oldText !== null && oldText !== '' && oldPlan !== null && !oldPlan.ok && oldPlan.reason === 'absent'
    if (gainsBlock) {
      const { planMigration, MigrateError, noHistory, lowersLane, oldLane } = await import('./migrate')
      const body = text.slice(parsed.plan.end)
      const lost = lostHistory(oldText, body)
      if (lost !== null) {
        refusals.push({ field: slug + ' block', rule: 'a migration keeps every old Validation, blocked and decision entry (append-only); gone or rewritten: ' + shown(lost).slice(0, 120), next: await back(plan) })
        continue
      }
      try {
        oldBlock = planMigration(shown(oldText)).block
      } catch (e) {
        if (!(e instanceof MigrateError)) throw e
        // An old plan migrate refuses may be fixed in the commit that migrates it: the fixed body is then the old side.
        // An entry the fix adds would be taken for a committed approval nobody judged.
        const before = new Set(readBody(oldText, 0).validation().map((entry) => entry.raw))
        const forged = readBody(body, 0).validation().find((entry) => !before.has(entry.raw))
        if (forged !== undefined) {
          refusals.push({ field: slug + ' block', rule: 'the fix of an old plan adds a Validation entry: ' + shown(firstLine(forged.raw)).slice(0, 120), next: await back(plan) })
          continue
        }
        try {
          oldBlock = planMigration(shown(body)).block
        } catch {
          // Refused below, with the reason the old text gave.
        }
        // Without a phase or a verdict in the old text there is nothing to migrate: it is judged as a new plan.
        if (oldBlock === null && !noHistory(shown(oldText), shown(body))) {
          // Fail closed: a block migrate would not write is not judged as a new plan over old history.
          refusals.push({
            field: slug + ' block',
            rule: 'a block was added over an old-shape plan that zhrn plan migrate refuses (' + e.message + ')',
            next: await back(plan, ', fix the old plan by hand'),
          })
          continue
        }
        // Migrated from a changed body, or a new block: checkBlock cannot see the lane of the old header.
        if (lowersLane(shown(oldText), parsed.plan.block.lane)) {
          refusals.push({ field: slug + ' lane', rule: 'the old header counts as lane ' + oldLane(shown(oldText)) + ', the block says ' + parsed.plan.block.lane, next: await back(plan) })
          continue
        }
      }
    }
    // The draft zhrn plan new wrote over an old plan still opens its text with the old header.
    if (oldPlan !== null && oldPlan.ok && oldText !== null && parsed.ok && oldPlan.plan.block.lane !== parsed.plan.block.lane && oldPlan.plan.block.phases.length === 0) {
      const { lowersLane, oldLane } = await import('./migrate')
      const header = shown(oldText.slice(oldPlan.plan.end))
      if (lowersLane(header, parsed.plan.block.lane)) {
        refusals.push({ field: slug + ' lane', rule: 'the old header counts as lane ' + oldLane(header) + ', the block says ' + parsed.plan.block.lane, next: await back(plan, null) })
        continue
      }
    }
    const known = new Set<string>()
    const sides: Set<string>[] = []
    let unknownParent: Refusal | null = null
    for (const parent of mergeParents()) {
      const theirs = await readOld(deps, parent, plan, 'latin1')
      // A parent without the plan is still a side: it holds no line.
      const side = theirs === null ? null : readPlan(theirs)
      unknownParent ??= unknownVersion(slug, side, ' of a merge parent')
      // A parent without a block holds no record line.
      const lines = side !== null && side.ok ? side.plan.block.records.map((r) => serializeRecord(r)) : []
      for (const line of lines) known.add(line)
      sides.push(new Set(lines))
    }
    if (unknownParent !== null) {
      refusals.push(unknownParent)
      continue
    }
    if (!parsed.ok) {
      if (parsed.reason === 'malformed') {
        refusals.push({ field: slug + ' ' + parsed.field, rule: 'line ' + parsed.line + ': ' + shown(parsed.rule), next: oldPlan !== null && !oldPlan.ok && oldPlan.reason === 'absent' ? await back(plan) : restore(plan.path) })
      } else if (oldBlock !== null) {
        refusals.push({ field: slug + ' block', rule: 'the zhrn-plan block was removed', next: restore(plan.path) })
      } else {
        // MERGE: a plan a parent already holds, byte for byte, is not changed by this commit.
        let held = false
        for (const parent of mergeParents()) held ||= (await readBlob(deps, parent, plan.path, 'latin1')) === text
        // migrate reads active plans only: a closed plan is left as it was, one that is new here goes back to active/.
        const active = ACTIVE_PLANS_DIR + '/' + slug + '.md'
        const migrate = 'zhrn plan migrate --plan ' + slug
        const next = plan.path === active ? migrate
          : plan.status === 'M' || (await readBlob(deps, head, active)) !== null ? await back(plan)
          : 'mkdir -p ' + ACTIVE_PLANS_DIR + ', then git mv ' + plan.path + ' ' + active + ', then ' + migrate
        if (!held) refusals.push({ field: slug + ' block', rule: 'a plan without a zhrn-plan block cannot be added or changed', next })
      }
      continue
    }
    // The lane and judge rules apply to judged lines only: a plan that adds none costs no further git read.
    const oldRecords = new Set(oldBlock === null ? [] : oldBlock.records.map((r) => serializeRecord(r)))
    const judged = parsed.plan.block.records.some((r) => r.kind === 'v' && r.verdict !== 'BLOCKED' && r.verdict !== 'UNBLOCKED' && !oldRecords.has(serializeRecord(r)) && !known.has(serializeRecord(r)))
    if (judged && gate === null) gate = await buildGate()
    const built = gate
    // R8 reads the judge range for a high-risk lane or a mode-full line only.
    const laneOf = (declared: Lane): Lane => (built === null || declared === 'high-risk' ? 'high-risk' : raiseLane(declared, built.lanePaths(), built.globs, built.exempt))
    if (built !== null && (laneOf(parsed.plan.block.lane) === 'high-risk' || parsed.plan.block.records.some((r) => r.kind === 'v' && r.mode === 'full'))) {
      await built.prepare()
    }
    const policyNeed = built === null ? [] : await built.policy()
    const env: RuleEnv = {
      path: plan.path,
      // Not built means no judged line was seen; both fail closed should a rule ask anyway.
      effectiveLane: laneOf,
      noDefaultBranch: built !== null && built.noDefault,
      judgeRange: () => (built === null ? none : built.judgeRange()),
      runProof: run,
      skipProofs,
      known,
      parents: sides,
      activeCopy: false,
      undo: gainsBlock ? await back(plan) : undefined,
      drop: dropped(plan.path),
      say: ctx.stdout,
      proofPolicy: () => policyNeed,
      diffPaths: (from, to) => {
        const diff = deps.git(changedPathsArgs(from, to))
        return diff.code === 0 ? diff.stdout.split('\0').filter((path) => path !== '') : null
      },
    }
    if (plan.path.startsWith(COMPLETED_PLANS_DIR + '/')) {
      env.activeCopy = (await readBlob(deps, head, ACTIVE_PLANS_DIR + '/' + slug + '.md')) !== null
    }
    refusals.push(...checkBlock(oldBlock, parsed.plan.block, env, text))
  }
  printRefusals(ctx, refusals)
  return refusals.length === 0 ? EXIT.OK : EXIT.REFUSED
}

async function guardTrailer(mode: string, file: string, ctx: PlanContext, deps: GuardDeps): Promise<number> {
  const path = isAbsolute(file) ? file : join(ctx.cwd, file)
  const message = deps.readFile(path)
  if (message === null) {
    ctx.stderr('error: cannot read the commit message file ' + file + '\n')
    return EXIT.INTERNAL
  }
  const trailers: PlanTrailer[] = []
  const unknown: Refusal[] = []
  for (const plan of changes(deps, 'HEAD', INDEX).plans) {
    const text = await readBlob(deps, INDEX, plan.path, 'latin1')
    const oldText = await readOld(deps, 'HEAD', plan, 'latin1')
    const next = text === null ? null : readPlan(text)
    const old = oldText === null ? null : readPlan(oldText)
    const slug = slugOf(plan.path)
    const refusal = unknownVersion(slug, next, '') ?? unknownVersion(slug, old, ' of the committed plan')
    if (refusal !== null) unknown.push(refusal)
    else if (next !== null && next.ok) trailers.push({ slug, phase: trailerPhase(old !== null && old.ok ? old.plan.block : null, next.plan.block) })
  }
  if (unknown.length > 0) {
    printRefusals(ctx, unknown)
    return EXIT.REFUSED
  }
  if (mode === 'prepare') {
    const prepared = prepareMessage(message, trailers)
    if (prepared !== message) deps.writeFile(path, prepared)
    return EXIT.OK
  }
  const refusals = checkMessage(message, trailers)
  printRefusals(ctx, refusals)
  return refusals.length === 0 ? EXIT.OK : EXIT.REFUSED
}

/** The seams bound to the real git, shell and file system. */
export function defaultGuardDeps(ctx: PlanContext): GuardDeps {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(ctx.env)) if (value !== undefined) env[key] = value
  const git = (args: string[], input?: string): GitResult => {
    const result = Bun.spawnSync(['git', ...args], { cwd: ctx.cwd, env, stdin: input === undefined ? 'ignore' : Buffer.from(input), stdout: 'pipe', stderr: 'ignore' })
    return { code: result.exitCode ?? 1, stdout: result.stdout.toString() }
  }
  const readFile = (path: string): string | null => {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  }
  // The worktree root and git dir come from the file system; git is asked only when they do not.
  const root = lazy((): string => {
    const found = env['GIT_DIR'] || env['GIT_WORK_TREE'] ? null : findRoot(ctx.cwd)
    if (found !== null) return found
    const top = git(['rev-parse', '--show-toplevel'])
    return top.code === 0 ? top.stdout.trim() : ctx.cwd
  })
  const gitDir = lazy((): string | null => {
    if (env['GIT_DIR']) return resolvePath(ctx.cwd, env['GIT_DIR'])
    const dotGit = join(root(), '.git')
    try {
      if (statSync(dotGit).isDirectory()) return dotGit
    } catch {
      return null
    }
    const link = /^gitdir: (.+)\n?$/.exec(readFile(dotGit) ?? '')
    return link?.[1] === undefined ? null : resolvePath(root(), link[1])
  })
  return {
    git,
    reader: createGitReader(root(), { env: ctx.env }),
    gitDir,
    hasRef(ref) {
      const dir = gitDir()
      if (dir === null || env['GIT_COMMON_DIR'] || env['GIT_NAMESPACE']) return null
      const shared = readFile(join(dir, 'commondir'))
      const common = shared === null ? dir : resolvePath(dir, shared.trim())
      // Loose and packed refs are the files backend; any other backend is git's to answer.
      if (existsSync(join(common, 'reftable'))) return null
      if (existsSync(join(common, ref))) return true
      return (readFile(join(common, 'packed-refs')) ?? '').split('\n').some((line) => line.endsWith(' ' + ref))
    },
    runProof(command, limitMs = PROOF_LIMIT_MS) {
      // The bound is defensive: a hung proof must not hold the commit forever. The proof gets
      // no GIT_* variable: a hook's GIT_DIR or GIT_INDEX_FILE would steer the git commands of the
      // proof's own fixture repositories into this repository; from the root git finds it anyway.
      const proofEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('GIT_')))
      const result = Bun.spawnSync(['sh', '-c', command], { cwd: root(), env: proofEnv, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: Math.ceil(limitMs) })
      return { code: result.exitCode ?? 124, output: result.stdout.toString() + result.stderr.toString() }
    },
    readFile,
    writeFile(path, text) {
      writeFileSync(path, text)
    },
  }
}

const USAGE = 'usage: zhrn plan guard [--staged [<merge-parent>...]] | --range <base>..<head> [--no-proofs] | --trailer prepare|check <msgfile>\n'

/** args is what follows "zhrn plan guard". Resolves the exit code: 0 ok, 1 refused, 2 usage, 3 git or internal error. */
export async function runGuard(args: string[], ctx: PlanContext, deps: GuardDeps = defaultGuardDeps(ctx)): Promise<number> {
  try {
    const [flag, ...rest] = args
    if (flag === undefined || flag === FLAG_STAGED) {
      if (rest.some((arg) => arg.startsWith('-'))) {
        ctx.stderr(USAGE)
        return EXIT.USAGE
      }
      return await guardDiff('HEAD', INDEX, rest, ctx, deps)
    }
    if (flag === FLAG_RANGE) {
      const skipProofs = rest.length === 2 && rest[1] === FLAG_NO_PROOFS
      const match = rest.length === 1 || skipProofs ? /^([^.\s][^\s]*?)\.\.([^.\s][^\s]*)$/.exec(rest[0] ?? '') : null
      if (match?.[1] === undefined || match[2] === undefined) {
        ctx.stderr(USAGE)
        return EXIT.USAGE
      }
      return await guardDiff(match[1], match[2], [], ctx, deps, skipProofs)
    }
    if (flag === FLAG_TRAILER && rest.length === 2 && (rest[0] === 'prepare' || rest[0] === 'check') && rest[1] !== undefined) {
      return await guardTrailer(rest[0], rest[1], ctx, deps)
    }
    ctx.stderr(USAGE)
    return EXIT.USAGE
  } catch (error) {
    ctx.stderr('error: zhrn plan guard: ' + (error instanceof Error ? error.message : String(error)) + '\n')
    return EXIT.INTERNAL
  }
}
