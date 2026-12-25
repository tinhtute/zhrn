// zhrn plan guard: accepts only plan diffs a verb could have produced (plan
// zhrn-plan-state, R7, R8, R12). Three modes: the staged index (pre-commit,
// pre-merge-commit), a revision range (CI, pre-push) and the commit trailer.
//
// New-shape plans (a "zhrn-plan: 1" block) are judged on the block alone; the
// body is never read. Old-shape plans (five sections, no block) go through the
// old-shape reader for one release: Validation and Log append-only, proof
// re-execution, and the R3/H3/R4/R8-presence judge rules of the shell hook
// this module replaces.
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
//   POLICY        .monows/proof-policy.json at the base names classes for changed paths; an approvable line's
//                 set lists them and holds a zhrn check formal --expect pass and --expect violation command
//   POLICY WEAKEN an entry removed from, or lowered in, .monows/proof-policy.json needs an owner decision line
// Nothing read from the environment relaxes a rule here. ZHRN_DEFAULT_BRANCH
// only names the branch a range forks from; the pre-push hook also reads it to
// pass --no-proofs, and only for a ref proven not to be the default.

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve as resolvePath } from 'node:path'
import { GlobError, globMatches, pathLists } from '../paths'
import { baseFromLog } from './baseline'
import { currentProofSet, endLine, isEndLine, lastVLine, parseBlock, proofSetHash, serializeRecord } from './block'
import { createGitReader } from './gitread'
import { findRoot } from './select'
import builtinModels from '../../../models.json'
import { checkMessage, phaseDone, prepareMessage, trailerPhase, type PlanTrailer } from './trailer'
import {
  ACTIVE_PLANS_DIR,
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

// ── Seams ───────────────────────────────────────────────────────────────────

export interface GitResult {
  code: number
  stdout: string
}

export interface ProofResult {
  code: number
  output: string
}

/** Everything the guard touches outside its arguments; tests pass fakes. */
export interface GuardDeps {
  /** Runs git in ctx.cwd; never throws on a non-zero exit. */
  git(args: string[], input?: string): GitResult
  /** In-process reads (gitread.ts); without one, blobs come from git show. */
  reader?: GitReader
  /** The git dir of this worktree, found without a spawn; null when it cannot be. */
  gitDir?(): string | null
  /** Whether a full ref name exists, read from disk; null when only git can tell. */
  hasRef?(ref: string): boolean | null
  /** Runs one proof command through sh -c at the repository root. */
  runProof(command: string): ProofResult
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
  /** judgeProfiles ids from models.json at the lower bound: exact logical ids a Validation judge_profile: may name, never a judge_model. */
  profiles?: string[]
  inRange(sha: string): boolean
}

export interface RuleEnv {
  /** Repository-relative plan path. */
  path: string
  /** The declared lane, raised to high-risk by an always-review path (R6). */
  effectiveLane(declared: Lane): Lane
  judgeRange(): JudgeRange | string
  runProof(command: string): ProofResult
  /** Record lines (new shape) or entry texts (old shape) a merge parent already holds. */
  known: Set<string>
  /** The same lines, one set per merge parent. Unset, known stands in as a single parent. */
  parents?: Set<string>[]
  /** completed/<slug>.md while active/<slug>.md still exists: a copy, not a move. */
  activeCopy: boolean
  say(text: string): void
  /** True when no default branch resolved, so a lane below high-risk was judged high-risk (fail closed). */
  noDefaultBranch?: boolean
  /** --no-proofs (pre-push): a cannot-fail proof is still refused; the others are not re-executed. */
  skipProofs?: boolean
  /** POLICY: the classes .monows/proof-policy.json at the base requires for the changed paths, or why it cannot tell (fail closed). Unset: none. */
  proofPolicy?(): ProofClass[] | string
}

// ── Shared rules ────────────────────────────────────────────────────────────

const REQUIRED_CLASSES: Record<Lane, ProofClass[]> = {
  tiny: ['output'],
  normal: ['output', 'unit'],
  'high-risk': ['output', 'unit', 'integration'],
}

/** The proof policy: path globs that require a proof class, read at the range base (formal-gate R7). */
export const POLICY_FILE = '.monows/proof-policy.json'

/** check-risk.md "Always-review paths": the built-in list; AGENTS.md adds its own. The proof policy raises the lane too. */
const RISKY_GLOBS = [
  'AGENTS.md', POLICY_FILE, '.github/*', '.gitlab-ci.yml', '*Cargo.toml', '*Cargo.lock', '*package.json', '*package-lock.json',
  '*bun.lock', '*pnpm-lock.yaml', '*yarn.lock', '*go.mod', '*go.sum', '*migrations/*', '*schema*',
]

function approvable(verdict: string): boolean {
  return verdict === 'APPROVED' || verdict === 'APPROVE_WITH_REQUESTS'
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
  if (declared === 'high-risk' || paths === null) return 'high-risk'
  const exempted = (p: string): boolean => p !== 'AGENTS.md' && p !== POLICY_FILE && exempt.some((g) => globMatches(g, p))
  return paths.some((p) => !exempted(p) && globs.some((g) => globMatches(g, p))) ? 'high-risk' : declared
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

export const DEFAULT_FORMAL_TIMEOUT = 280
export type FormalOptions = {
  expect: 'pass' | 'violation' | undefined
  timeout: number
  violationExit: number | undefined
  violationMatch: RegExp | undefined
  command: string[]
}
export type FormalArgs = { help: true } | ({ help: false } & FormalOptions) | null

/**
 * The options of `zhrn check formal <argv>`; null is a usage error. One parser for both readers:
 * the formal wrapper runs with it, and wrapperExpects reads a proof's wrapper options with it, so the two cannot drift.
 */
export function parseFormalArgs(argv: string[]): FormalArgs {
  const parsed = parseFormalOptions(argv)
  // --expect violation with no declared signal could never be satisfied honestly: fail closed.
  if (parsed !== null && !parsed.help && parsed.expect === 'violation' && parsed.violationExit === undefined && parsed.violationMatch === undefined) {
    return null
  }
  return parsed
}

function parseFormalOptions(argv: string[]): FormalArgs {
  const opts: FormalOptions = {
    expect: undefined,
    timeout: DEFAULT_FORMAL_TIMEOUT,
    violationExit: undefined,
    violationMatch: undefined,
    command: [],
  }
  let i = 0
  const value = (): string | undefined => argv[++i]
  for (; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--') {
      opts.command = argv.slice(i + 1)
      return opts.command.length === 0 ? null : { help: false, ...opts }
    }
    if (arg === '-h' || arg === '--help') return { help: true }
    if (arg === '--expect') {
      const v = value()
      // a second --expect would let the text `--expect violation` stand in a command that expects pass
      if (opts.expect !== undefined || (v !== 'pass' && v !== 'violation')) return null
      opts.expect = v
    } else if (arg === '-t' || (arg.startsWith('-t') && arg.length > 2)) {
      const v = arg === '-t' ? value() : arg.slice(2)
      if (v === undefined || !/^\d+(\.\d+)?$/.test(v)) return null
      opts.timeout = Number(v)
    } else if (arg === '--violation-exit') {
      const v = value()
      // 126 and 127 classify as tool missing first, so they could never mean violation.
      if (v === undefined || !/^\d+$/.test(v)) return null
      const n = Number(v)
      if (n < 1 || n > 255 || n === 126 || n === 127) return null
      opts.violationExit = n
    } else if (arg === '--violation-match') {
      const v = value()
      if (v === undefined || v === '') return null
      try {
        opts.violationMatch = new RegExp(v, 'm')
      } catch {
        return null
      }
    } else {
      return null
    }
  }
  return null // no `--`: the command boundary is required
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

// ── POLICY: .monows/proof-policy.json (formal-gate R7) ─────────────────────
//
// Shape, and nothing else (an unknown key, a second spelling or a bad value does not parse, fail closed):
//   {"version": 1, "rules": [{"glob": "cli/src/plan/**", "class": "model"}, ...]}
// glob is a cli/src/paths glob matched against repository-relative changed paths; class is one of
// PROOF_CLASSES. An empty rules list requires nothing. The policy is read at the range base (--range: the
// base; --staged: the fork point from the default branch, as models.json), never at the head.

export interface PolicyRule {
  glob: string
  class: ProofClass
}

/** The rules of a policy text, or why it does not parse. */
export function parseProofPolicy(text: string): PolicyRule[] | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return 'invalid JSON (' + (e instanceof Error ? e.message : String(e)) + ')'
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return 'not a JSON object'
  const top = parsed as Record<string, unknown>
  const extra = Object.keys(top).filter((k) => k !== 'version' && k !== 'rules')
  if (extra.length > 0) return 'unknown key ' + extra[0]
  if (top['version'] !== 1) return 'version is not 1'
  if (!Array.isArray(top['rules'])) return 'rules is not a list'
  const rules: PolicyRule[] = []
  for (const [i, raw] of (top['rules'] as unknown[]).entries()) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return 'rules[' + i + '] is not an object'
    const rule = raw as Record<string, unknown>
    const keys = Object.keys(rule)
    if (keys.length !== 2 || typeof rule['glob'] !== 'string' || typeof rule['class'] !== 'string') return 'rules[' + i + '] is not exactly {"glob", "class"} strings'
    const glob = rule['glob']
    const cls = rule['class']
    if (glob === '') return 'rules[' + i + '] has an empty glob'
    if (!(PROOF_CLASSES as readonly string[]).includes(cls)) return 'rules[' + i + '] class ' + cls + ' is not one of ' + PROOF_CLASSES.join(',')
    try {
      globMatches(glob, POLICY_FILE)
    } catch (e) {
      return 'rules[' + i + '] glob ' + glob + ': ' + (e instanceof Error ? e.message : String(e))
    }
    rules.push({ glob, class: cls as ProofClass })
  }
  return rules
}

/** The classes rules require for the changed paths; null paths (no range) match every rule (fail closed). */
export function policyClasses(rules: PolicyRule[], paths: string[] | null): ProofClass[] | string {
  try {
    return PROOF_CLASSES.filter((c) => rules.some((r) => r.class === c && (paths === null || paths.some((p) => globMatches(r.glob, p)))))
  } catch (e) {
    if (e instanceof GlobError) return POLICY_FILE + ': ' + e.message
    throw e
  }
}

/**
 * The shell words of a command, split into simple commands at &&, ||, ;, |, & and line breaks outside
 * quotes; single and double quotes and backslash escapes as sh reads them. Null when a quote is open
 * or the command uses a construct read here as nothing (backticks, $( ), a subshell): never a wrapper.
 * `ops` receives each operator that ends a non-empty simple command, so a caller can tell a chain whose
 * exit status is the last command's (&& only) from one that throws a status away (||, ;, |, &).
 */
export function simpleCommands(command: string, ops: string[] = []): string[][] | null {
  const commands: string[][] = []
  let words: string[] = []
  let word: string | null = null
  const end = (): void => {
    if (word !== null) words.push(word)
    word = null
  }
  const split = (op: string | null): void => {
    end()
    if (words.length > 0) {
      commands.push(words)
      if (op !== null) ops.push(op)
    } else if (op !== null && op !== '\n') ops.push(op)
    words = []
  }
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i] as string
    if (c === "'") {
      const close = command.indexOf("'", i + 1)
      if (close === -1) return null
      word = (word ?? '') + command.slice(i + 1, close)
      i = close
    } else if (c === '"') {
      let j = i + 1
      let text = ''
      for (; j < command.length && command[j] !== '"'; j += 1) {
        const d = command[j] as string
        if (d === '`' || (d === '$' && command[j + 1] === '(')) return null
        if (d === '\\' && j + 1 < command.length && '$`"\\\n'.includes(command[j + 1] as string)) {
          text += command[j + 1]
          j += 1
        } else text += d
      }
      if (j >= command.length) return null
      word = (word ?? '') + text
      i = j
    } else if (c === '\\') {
      if (i + 1 >= command.length) return null
      word = (word ?? '') + command[i + 1]
      i += 1
    } else if (c === '`' || c === '(' || c === ')' || (c === '$' && command[i + 1] === '(')) {
      return null
    } else if (c === ';' || c === '&' || c === '|' || c === '\n') {
      const doubled = (c === '&' || c === '|') && command[i + 1] === c
      split(doubled ? c + c : c)
      if (doubled) i += 1
    } else if (c === ' ' || c === '\t') {
      end()
    } else {
      word = (word ?? '') + c
    }
  }
  split(null)
  return commands
}

/** How a simple command names zhrn: a word whose basename is zhrn or zhrn-dev, or bun [run] [--bun] <.../cli.ts or zhrn*.js>. */
function zhrnAt(words: string[]): number {
  let i = 0
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] as string)) i += 1
  const base = (w: string | undefined): string => (w ?? '').slice((w ?? '').lastIndexOf('/') + 1)
  if (/^zhrn(-dev)?$/.test(base(words[i]))) return i + 1
  if (base(words[i]) !== 'bun') return -1
  i += 1
  while (words[i] === 'run' || words[i] === '--bun') i += 1
  return /^(cli\.ts|zhrn[A-Za-z0-9._-]*\.js)$/.test(base(words[i])) ? i + 1 : -1
}

/**
 * POLICY: the --expect outcomes a proof command asks zhrn check formal for, read from its text alone
 * (never run). A simple command counts only when its command word is zhrn (see zhrnAt) followed by
 * check formal, and its options parse with parseFormalArgs, the parser zhrn check formal itself uses
 * (cli/src/check/formal.ts): one --expect, -t <seconds>, --violation-exit <1-255, not 126 or 127>,
 * --violation-match <regex>, nothing else, and a command after --. --expect violation counts only with
 * --violation-exit or --violation-match; -h never counts.
 * Whether the wrapped command is a real checker is not judged here (NG7).
 */
export function wrapperExpects(command: string): Set<'pass' | 'violation'> {
  const found = new Set<'pass' | 'violation'>()
  const ops: string[] = []
  const commands = simpleCommands(command, ops)
  // Only an && chain fails when the wrapper fails; ||, ;, |, & or a line break let its verdict go unseen.
  if (commands === null || ops.some((op) => op !== '&&')) return found
  for (const words of commands) {
    const at = zhrnAt(words)
    if (at === -1 || words[at] !== 'check' || words[at + 1] !== 'formal') continue
    const parsed = parseFormalArgs(words.slice(at + 2))
    if (parsed === null || parsed.help || parsed.expect === undefined) continue
    found.add(parsed.expect)
  }
  return found
}

/** POLICY on one approvable line: its set lists every class the policy requires and holds the wrapper pair. */
function policyRefusal(field: string, phase: string, lane: Lane | null, classes: string[], proofs: string[], env: RuleEnv, next?: string): Refusal | null {
  const need = env.proofPolicy?.() ?? []
  if (typeof need === 'string') {
    return { field, rule: 'POLICY: ' + need + ' (failed closed)', next: next ?? 'fix ' + POLICY_FILE + ' on the default branch so that it parses, then gate again' }
  }
  if (need.length === 0) return null
  const missing = need.filter((c) => !classes.includes(c))
  const held = new Set(proofs.flatMap((command) => [...wrapperExpects(command)]))
  const lacks = (['pass', 'violation'] as const).filter((e) => !held.has(e))
  if (missing.length === 0 && lacks.length === 0) return null
  const problems = [
    ...(missing.length > 0 ? ['lacks class ' + missing.join(',')] : []),
    ...lacks.map((e) => 'lacks a wrapper --expect ' + e + ' command' + (e === 'violation' ? ' (with --violation-exit or --violation-match)' : '')),
  ]
  const want = PROOF_CLASSES.filter((c) => (lane !== null && REQUIRED_CLASSES[lane].includes(c)) || need.includes(c) || classes.includes(c))
  return {
    field,
    rule: 'POLICY: changed paths match ' + POLICY_FILE + ' rules that require class ' + need.join(',') + '; the proof set ' + problems.join('; '),
    next:
      next ??
      'zhrn plan amend ' + phase + ' --classes ' + want.join(',') + " --proof 'zhrn check formal --expect pass -- <cmd>' --proof 'zhrn check formal --expect violation --violation-exit <n> -- <cmd>'",
  }
}

// ── New shape: the block ────────────────────────────────────────────────────

/** The one base change `zhrn plan base` may write: none to the Log derivation, with its decision line present. */
function baseWriteFromLog(oldBase: Block['base'], nextBase: Block['base'], text: string): boolean {
  if (oldBase !== null || nextBase === null) return false
  const derived = baseFromLog(text)
  if (!derived.ok || derived.sha !== nextBase.sha || derived.rc !== nextBase.rc) return false
  const line = new RegExp(
    '^- \\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z — plan — decision — base: none → ' +
      derived.sha +
      ' rc=' +
      derived.rc +
      ' from ' +
      derived.lines +
      ' Log baseline line\\(s\\) \\(zhrn plan base\\)$',
    'm',
  )
  const lines = text.split('\n')
  const start = lines.findIndex((lineText) => lineText === '## Log')
  if (start === -1) return false
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if ((lines[i] as string).startsWith('## ')) {
      end = i
      break
    }
  }
  return line.test(lines.slice(start + 1, end).join('\n'))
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
  return isEndLine(record) ? record.kind : record.kind + ' ' + record.phase + ' ' + record.seq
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
    if ((range.profiles ?? []).includes(line.judgeModel ?? '')) {
      return { field, rule: 'R8: judge model ' + line.judgeModel + ' is a judgeProfiles id; judge_model names the model the judge ran on (' + range.allow.join(' ') + '), and the profile goes in the Validation judge_profile: sub-bullet', next }
    }
    return { field, rule: 'R8: judge model ' + line.judgeModel + ' is not a judge in models.json: ' + range.allow.join(' '), next }
  }
  if (!range.inRange(line.judgedSha ?? '')) {
    return { field, rule: 'R8: judged sha ' + (line.judgedSha ?? '').slice(0, 12) + ' is not in the range ' + (range.lower ?? '').slice(0, 12) + '..' + range.upper.slice(0, 12), next }
  }
  return null
}

function closeRefusals(next: Block): Refusal[] {
  const refusals: Refusal[] = []
  for (const phase of next.phases) {
    const command = gateCommand(phase.name, next.lane)
    if (!phaseDone(next, phase.name)) {
      const last = lastVLine(next, phase.name)
      const why = last === null ? 'has no v line' : !approvable(last.verdict) ? 'ends on ' + last.verdict : 'was approved on a proof set that has since been amended (stale)'
      refusals.push({ field: 'close', rule: 'phase ' + phase.name + ' ' + why + '; close needs a current APPROVED line for every phase', next: command })
      continue
    }
    const last = lastVLine(next, phase.name)
    if (last === null) continue
    if (next.lane === 'high-risk' && (last.mode !== 'full' || last.judge !== 'independent')) {
      refusals.push({ field: 'close', rule: 'lane high-risk: the last line of phase ' + phase.name + ' must be mode full with an independent judge', next: command })
    } else if (next.lane === 'normal' && last.mode !== 'gate' && last.mode !== 'full') {
      refusals.push({ field: 'close', rule: 'lane normal: the last line of phase ' + phase.name + ' must be mode gate or full', next: command })
    }
  }
  return refusals
}

function profileProblem(profile: string, range: JudgeRange): string {
  const known = range.profiles ?? []
  return 'judge_profile ' + profile + ' is not in judgeProfiles of models.json' + (known.length > 0 ? ': ' + known.join(' ') : ' (none listed)')
}

/** R8: a judge_profile: on the Validation entry behind a v line must be a judgeProfiles id at the range base. */
function profileRefusal(text: string, line: VLine, env: RuleEnv): Refusal | null {
  for (const entry of oldShapeEntries(text, '## Validation')) {
    if (entryPhase(entry) !== line.phase) continue
    const plain = entry.replace(/`/g, '')
    const sha = entryField(plain, 'judged_sha')
    if (sha.length < 7 || !(line.judgedSha ?? '').startsWith(sha)) continue
    const profile = entryField(plain, 'judge_profile')
    if (profile === '') continue
    const range = env.judgeRange()
    if (typeof range === 'string') return { field: recordLabel(line), rule: 'R8: ' + range + ' (failed closed)', next: 'git fetch origin' }
    if (!(range.profiles ?? []).includes(profile)) return { field: recordLabel(line), rule: 'R8: ' + profileProblem(profile, range), next: 'name a judgeProfiles id in judge_profile:, or drop the sub-bullet' }
  }
  return null
}

/**
 * Refusals for a block against the block it replaces (null: the plan is new).
 * Old lines are compared as serialised bytes; the grammar has one spelling per
 * block, so equal bytes and equal records are the same thing.
 */
export function checkBlock(old: Block | null, next: Block, env: RuleEnv, text = ''): Refusal[] {
  const refusals: Refusal[] = []
  const slug = env.path.slice(env.path.lastIndexOf('/') + 1).replace(/\.md$/, '')
  const undo = restore(env.path)
  const oldLines = new Set<string>()

  if (old !== null) {
    if (old.lane !== next.lane) refusals.push({ field: 'lane', rule: 'changed from ' + old.lane + ' to ' + next.lane + '; no verb changes the lane after new', next: undo })
    if (JSON.stringify(old.base) !== JSON.stringify(next.base) && !baseWriteFromLog(old.base, next.base, text)) refusals.push({ field: 'base', rule: 'changed; only new writes base', next: undo })
    if (JSON.stringify(old.phases) !== JSON.stringify(next.phases)) refusals.push({ field: 'phases', rule: 'phase or after lines changed; only new declares them', next: undo })
    const nextLines = new Set(next.records.map((r) => serializeRecord(r)))
    for (const record of old.records) {
      const line = serializeRecord(record)
      oldLines.add(line)
      if (nextLines.has(line)) continue
      const how = record.kind === 'p' ? 'proof sets change only through amend, which appends' : 'committed lines are append-only'
      refusals.push({ field: recordLabel(record), rule: 'line changed or removed; ' + how, next: undo })
    }
  }
  // MERGE: append-only holds per side. A hand-resolved merge that drops a parent's p or v line (say the set that
  // superseded an approval) is refused like one that drops a committed line; the merge driver's union keeps them all.
  const parentSides = env.parents ?? (env.known.size > 0 ? [env.known] : [])
  const kept = new Set(next.records.map((r) => serializeRecord(r)))
  const reported = new Set<string>()
  for (const side of parentSides) {
    for (const line of side) {
      const held = /^([pv]): (\S+) (\d+)[ \t]/.exec(line)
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

  const added = next.records.filter((r) => {
    const line = serializeRecord(r)
    return !oldLines.has(line) && !env.known.has(line)
  })
  const ended = old === null ? null : endLine(old)
  if (ended !== null && added.length > 0) {
    refusals.push({ field: ended.kind, rule: 'the plan is ' + END_WORD[ended.kind] + '; no line may follow ' + ended.kind, next: undo })
  }
  const ran = new Set<string>()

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
    const sha = isEndLine(record) ? record.sha : record.kind === 'v' ? record.judgedSha : null
    if (sha !== null && next.base !== null && sha.length !== next.base.sha.length) {
      refusals.push({ field: recordLabel(record), rule: 'commit id must match the plan base object format', next: undo })
      continue
    }
    if (record.kind === 'close') {
      refusals.push(...closeRefusals(next))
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
    const judged = judgeRefusal(record, lane, env, next.lane) ?? (lane === 'high-risk' || record.mode === 'full' ? profileRefusal(text, record, env) : null)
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
    if (endLine(next) === null) refusals.push({ field: 'close', rule: 'a plan under completed/ needs a close or abandon line', next: 'zhrn plan close --plan ' + slug })
    if (env.activeCopy) {
      refusals.push({ field: 'path', rule: 'the plan exists under active/ and completed/; ending a plan moves it, never copies it', next: 'git rm --cached ' + ACTIVE_PLANS_DIR + '/' + slug + '.md' })
    }
  }
  return refusals.map((r) => ({ ...r, field: slug + ' ' + r.field }))
}

// ── Old shape: the five-section reader (R12, one release) ───────────────────

/** Entries of one "## " section: each starts at an unindented "- " line; trailing whitespace trimmed. */
export function oldShapeEntries(text: string, heading: string): string[] {
  const entries: string[] = []
  let inside = false
  let current: string | null = null
  const flush = (): void => {
    if (current !== null) entries.push(current.replace(/\s+$/, ''))
    current = null
  }
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) {
      if (inside) flush()
      inside = line === heading
      continue
    }
    if (!inside) continue
    if (line.startsWith('- ')) {
      flush()
      current = line
    } else if (current !== null) {
      current += '\n' + line
    }
  }
  flush()
  return entries
}

function firstLine(entry: string): string {
  const eol = entry.indexOf('\n')
  return eol === -1 ? entry : entry.slice(0, eol)
}

/** The verdict on the entry's first line only; a quoted verdict deeper down never counts. */
function entryVerdict(entry: string): string {
  const match = /`?verdict`?[ \t]*[:`][ \t]*`?(APPROVED|APPROVE_WITH_REQUESTS|REQUEST_CHANGES)/.exec(firstLine(entry))
  return match?.[1] ?? ''
}

function entryPhase(entry: string): string {
  // "phase" as a word: "multiphase foo" or "sub-phase foo" names no phase
  const match = /(?:^|[^\w-])phase (\S+)/.exec(firstLine(entry).replace(/`/g, ''))
  return match?.[1] ?? ''
}

function entryProofs(entry: string): string[] {
  const proofs: string[] = []
  for (const line of entry.split('\n')) {
    const match = /^\s{2,}- `([^`]+)`/.exec(line)
    if (match?.[1] !== undefined && match[1].trim() !== '') proofs.push(match[1])
  }
  return proofs
}

function entryField(plain: string, field: string): string {
  const match = new RegExp('^\\s{2,}- ' + field + ':[ \\t]*(\\S+)', 'm').exec(plain)
  return match?.[1] ?? ''
}

function oldShapeLane(text: string): Lane | null {
  const lines = text.split('\n')
  if (lines[0] !== '---') return null
  for (const line of lines.slice(1)) {
    if (line === '---') return null
    const match = /^lane:[ \t]*(\S+)/.exec(line)
    if (match !== null) return match[1] === 'tiny' || match[1] === 'normal' || match[1] === 'high-risk' ? match[1] : null
  }
  return null
}

function isKeptLogEntry(entry: string): boolean {
  return /(^- \S+ | — )(blocked|decision)([\s:(]|$)/.test(firstLine(entry))
}

/** Whether an added old-shape verdict can reach the judge_profile range check. */
function oldShapeNeedsJudgeRange(oldText: string, newText: string, known: Set<string>, laneOf: (declared: Lane) => Lane): boolean {
  const seen = new Set(oldShapeEntries(oldText, '## Validation'))
  const declared = oldShapeLane(newText)
  const lane = declared === null ? null : laneOf(declared)
  return oldShapeEntries(newText, '## Validation').some((entry) => {
    if (seen.has(entry) || known.has(entry) || entryVerdict(entry) === '') return false
    const plain = entry.replace(/`/g, '')
    const full = /mode:[ \t]*full|\smode[ \t]+full/.test(firstLine(plain))
    return lane === 'high-risk' || full
  })
}

/** Refusals for an unmigrated five-section plan against its old text ("" when new). */
export function checkOldShape(oldText: string, newText: string, env: RuleEnv): Refusal[] {
  const refusals: Refusal[] = []
  const slug = env.path.slice(env.path.lastIndexOf('/') + 1).replace(/\.md$/, '')
  const migrate = 'zhrn plan migrate --plan ' + slug
  const oldV = oldShapeEntries(oldText, '## Validation')
  const newV = oldShapeEntries(newText, '## Validation')
  const newL = new Set(oldShapeEntries(newText, '## Log'))
  const have = new Set(newV)
  for (const entry of oldV) {
    if (!have.has(entry)) refusals.push({ field: 'Validation', rule: 'entry removed or rewritten (append-only): ' + firstLine(entry).slice(0, 120), next: restore(env.path) })
  }
  for (const entry of oldShapeEntries(oldText, '## Log')) {
    if (isKeptLogEntry(entry) && !newL.has(entry)) {
      refusals.push({ field: 'Log', rule: 'blocked or decision entry removed or rewritten (append-only): ' + firstLine(entry).slice(0, 120), next: restore(env.path) })
    }
  }

  const seen = new Set(oldV)
  const declared = oldShapeLane(newText)
  for (const entry of newV) {
    if (seen.has(entry) || env.known.has(entry)) continue
    const head = firstLine(entry)
    const field = 'Validation ' + (entryPhase(entry) || head.slice(0, 40))
    const plain = entry.replace(/`/g, '')
    const lane = declared === null ? null : env.effectiveLane(declared)
    const sameSession = /judge:[ \t]*same-session/.test(plain)
    const full = /mode:[ \t]*full|\smode[ \t]+full/.test(firstLine(plain))
    if (lane === 'high-risk' && sameSession && declared !== 'high-risk' && env.noDefaultBranch === true) {
      refusals.push({ field, ...noDefaultR3 })
      continue
    }
    if (lane === 'high-risk' && sameSession) {
      refusals.push({ field, rule: 'R3: the lane is high-risk and the entry declares a same-session judge', next: migrate })
      continue
    }
    if (full && sameSession) {
      refusals.push({ field, rule: 'H3: mode full needs an independent judge', next: migrate })
      continue
    }
    const verdict = entryVerdict(entry)
    if (verdict !== '' && (lane === 'high-risk' || full)) {
      const problems: string[] = []
      if (!/^\s{2,}- judge:[ \t]*independent(\s|$)/m.test(plain)) problems.push('no judge: independent sub-bullet')
      const model = entryField(plain, 'judge_model')
      if (model === '') problems.push('no judge_model: sub-bullet')
      const sha = entryField(plain, 'judged_sha')
      const validSha = /^[0-9a-f]{7,40}$/.test(sha) || FULL_SHA.test(sha)
      if (sha === '') problems.push('no judged_sha: sub-bullet')
      else if (!validSha) problems.push('judged_sha ' + sha + ' is not a commit SHA')
      const profile = entryField(plain, 'judge_profile')
      const range = env.judgeRange()
      if (typeof range === 'string') {
        problems.push(range + ' (failed closed)')
      } else {
        if (model !== '' && !judgeModelAllowed(model, range.allow)) {
          if ((range.profiles ?? []).includes(model)) problems.push('judge model ' + model + ' is a judgeProfiles id; judge_model names the model the judge ran on (' + range.allow.join(' ') + '), and the profile goes in the Validation judge_profile: sub-bullet')
          else problems.push('judge model ' + model + ' is not a judge in models.json: ' + range.allow.join(' '))
        }
        if (validSha && !range.inRange(sha)) problems.push('judged sha ' + sha.slice(0, 12) + ' is not in the range ' + (range.lower ?? '').slice(0, 12) + '..' + range.upper.slice(0, 12))
        if (profile !== '' && !(range.profiles ?? []).includes(profile)) problems.push(profileProblem(profile, range))
      }
      if (problems.length > 0) {
        refusals.push({ field, rule: 'R8: ' + problems.join('; '), next: migrate })
        continue
      }
    }
    if (!approvable(verdict)) continue
    const proofs = entryProofs(entry)
    if (proofs.length === 0) {
      refusals.push({ field, rule: 'R2: verdict ' + verdict + ' cites no proof commands', next: migrate })
      continue
    }
    const line = plain.split('\n').find((l) => /^\s{2,}- proof_classes:/.test(l)) ?? ''
    const classes = line.replace(/^.*proof_classes:\s*/, '').replace(/\(.*/, '').split(/[,\s]+/)
    if (lane !== null) {
      const missing = REQUIRED_CLASSES[lane].filter((c) => !classes.includes(c))
      if (missing.length > 0) {
        refusals.push({ field, rule: 'R4: lane ' + lane + ' requires proof classes ' + REQUIRED_CLASSES[lane].join(',') + '; missing ' + missing.join(','), next: migrate })
        continue
      }
    }
    // the policy binds whatever the lane: a plan with no lane, or an unknown one, is no way around it
    const policy = policyRefusal(field, entryPhase(entry), lane, classes, proofs, env, migrate)
    if (policy !== null) {
      refusals.push(policy)
      continue
    }
    refusals.push(...proofRefusals(field, proofs, env, 'fix what the proof shows, then git commit'))
  }
  return refusals.map((r) => ({ ...r, field: slug + ' ' + r.field }))
}

// ── Git side ────────────────────────────────────────────────────────────────

const PLAN_PATH = new RegExp('^' + PLANS_DIR.replace(/\./g, '\\.') + '/(active|completed)/[^/]+\\.md$')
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
  const out = gitOut(deps, ['diff', ...range, '--raw', '-z', '-M'])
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

async function readBlob(deps: GuardDeps, rev: string, path: string): Promise<string | null> {
  if (deps.reader !== undefined) {
    const bytes = rev === INDEX ? await deps.reader.readIndexFile(path) : await deps.reader.readAt(rev, path)
    return bytes === null ? null : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')
  }
  const result = deps.git(['show', (rev === INDEX ? '' : rev) + ':' + path])
  return result.code === 0 ? result.stdout : null
}

/** The plan's text on the old side: same path, else its rename source, else its active/ predecessor. */
async function readOld(deps: GuardDeps, base: string, plan: ChangedPlan): Promise<string | null> {
  const same = await readBlob(deps, base, plan.path)
  if (same !== null) return same
  if (plan.from !== null) {
    const source = await readBlob(deps, base, plan.from)
    if (source !== null) return source
  }
  if (plan.path.startsWith(COMPLETED_PLANS_DIR + '/')) {
    return readBlob(deps, base, ACTIVE_PLANS_DIR + '/' + plan.path.slice(COMPLETED_PLANS_DIR.length + 1))
  }
  return null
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

export interface JudgePolicy {
  /** Model families a judge_model may name (models.json judges). */
  judges: string[]
  /** Runtime-neutral logical judge profile ids a Validation judge_profile: may name (models.json judgeProfiles). */
  profiles: string[]
}

/** The judges built into this binary from the zhrn repository's models.json: the list a repository without its own models.json at the base judges against. */
export const BUILTIN_JUDGES: readonly string[] = judgePolicyOf(JSON.stringify({ judges: builtinModels.judges })).judges

// R8: models.json at the base replaces the built-in judges, so one that lists none can only be fixed by editing it.
const JUDGES_EDIT = 'add "judges": ["' + BUILTIN_JUDGES.join('", "') + '"] (the built-in judges, or your own) to models.json and merge it to the default branch'

/** The judge policy at a range base: models.json when the base has one, else the built-in judges (no profiles). */
/** The judges at a range base: its models.json, else the built-in list only when the file is provably absent there (an unreadable one fails closed). */
export function basePolicyOf(models: string | null, absent: boolean): JudgePolicy {
  if (models !== null) return judgePolicyOf(models)
  return absent ? { judges: [...BUILTIN_JUDGES], profiles: [] } : judgePolicyOf(null)
}

/** Whether rev's tree resolves and holds no models.json; a tree read alone, so a missing blob does not count. */
function absentAt(deps: GuardDeps, rev: string, models: string | null): boolean {
  if (models !== null) return false
  const listed = deps.git(['ls-tree', '--name-only', rev, '--', 'models.json'])
  return listed.code === 0 && listed.stdout.trim() === ''
}

export function judgePolicyOf(models: string | null): JudgePolicy {
  if (models === null) return { judges: [], profiles: [] }
  try {
    const parsed = JSON.parse(models) as { judges?: unknown; judgeProfiles?: unknown }
    const legacy = Array.isArray(parsed.judges) ? parsed.judges.filter((j): j is string => typeof j === 'string' && /^[A-Za-z0-9._-]+$/.test(j)) : []
    const profiles: string[] = []
    if (parsed.judgeProfiles !== null && typeof parsed.judgeProfiles === 'object' && !Array.isArray(parsed.judgeProfiles)) {
      for (const [id, value] of Object.entries(parsed.judgeProfiles)) {
        // A profile id that repeats a judges family name would make one word mean both a model and a profile; the family wins.
        if (legacy.includes(id) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || value === null || typeof value !== 'object' || Array.isArray(value)) continue
        const profile = value as { tier?: unknown }
        if (typeof profile.tier === 'string' && profile.tier.length > 0) profiles.push(id)
      }
    }
    return { judges: legacy, profiles }
  } catch {
    return { judges: [], profiles: [] }
  }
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
  /** POLICY: the classes the policy at the base requires for lanePaths, or why it cannot tell. */
  policy(): Promise<ProofClass[] | string>
}

/** A decision line the owner wrote through zhrn plan log: "- <stamp> — <phase> — decision — owner ...". */
const OWNER_DECISION = /^- \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z — \S+ — decision — owner\b/

/** The lines of a plan's ## Log section, up to the next ## heading. */
function logLines(text: string): string[] {
  const lines = text.split('\n')
  const start = lines.indexOf('## Log')
  if (start === -1) return []
  const end = lines.findIndex((line, i) => i > start && line.startsWith('## '))
  return lines.slice(start + 1, end === -1 ? lines.length : end)
}

/** The owner's text of an owner decision line: what follows the line's own "decision — owner <date>:" marker. */
const OWNER_TEXT = /^- \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z — \S+ — decision — owner \d{4}-\d{2}-\d{2}:\s*(.*)$/

/**
 * The owner text, trimmed, as whitespace- or backtick-delimited tokens, one trailing period dropped. An approval
 * is the whole text, so words before "approve" or after the phrase never approve.
 */
function ownerTokens(line: string): string[] {
  const text = OWNER_TEXT.exec(line)?.[1] ?? ''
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
    const old = new Set(logLines((await readOld(deps, base, plan)) ?? ''))
    for (const line of logLines((await readBlob(deps, head, plan.path)) ?? '')) {
      if (!old.has(line) && OWNER_DECISION.test(line)) texts.push(ownerTokens(line))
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
 * POLICY WEAKEN: a change to .monows/proof-policy.json that weakens an entry needs the owner's approval of it,
 * as a decision line added to a plan ## Log in the same diff (the R6 SELF-GRANT line format):
 *   "approve removing <glob> <class> from .monows/proof-policy.json"
 * An entry (glob, class) of the base is weakened when the head holds no rule with the same glob and a class at
 * or after it in PROOF_CLASSES order (output < unit < integration < property < model < proof): the entry was
 * removed, its glob changed (narrowed or not), or its class lowered. A deleted or renamed file removes every
 * entry. A head that does not parse is refused. A base without the file, or one that does not parse, has
 * nothing to weaken, so a first policy and a repair pass (gates at a base that does not parse stay refused).
 */
async function policyWeakening(deps: GuardDeps, base: string, head: string, plans: ChangedPlan[]): Promise<Refusal[]> {
  const baseText = await readBlob(deps, base, POLICY_FILE)
  const before = baseText === null ? [] : parseProofPolicy(baseText)
  const headText = await readBlob(deps, head, POLICY_FILE)
  const after = headText === null ? [] : parseProofPolicy(headText)
  if (typeof after === 'string') {
    return [{ field: POLICY_FILE, rule: 'POLICY: the new ' + POLICY_FILE + ' does not parse: ' + after, next: 'write it as {"version":1,"rules":[{"glob":"<glob>","class":"<class>"}]}' }]
  }
  if (typeof before === 'string') return []
  const rank = (c: ProofClass): number => PROOF_CLASSES.indexOf(c)
  const approved = await ownerApprovals(deps, base, head, plans)
  const refusals: Refusal[] = []
  const seen = new Set<string>()
  for (const rule of before) {
    const key = rule.glob + ' ' + rule.class
    if (seen.has(key) || after.some((r) => r.glob === rule.glob && rank(r.class) >= rank(rule.class))) continue
    seen.add(key)
    const phrase = ['approve', 'removing', rule.glob, rule.class, 'from', POLICY_FILE]
    if (approved(phrase)) continue
    refusals.push({
      field: POLICY_FILE,
      rule: 'POLICY WEAKEN: removes ' + key + ' (an entry dropped, or its class lowered) without an owner decision line "' + phrase.join(' ') + '" in a plan ## Log in the same change',
      next: 'restore ' + key + ' in ' + POLICY_FILE + ', or the owner runs zhrn plan log <phase> decision "owner <date>: ' + phrase.join(' ') + '" in this change',
    })
  }
  return refusals
}

/**
 * POLICY: the rules at rev; null when the file is absent there (no requirement), a problem when it cannot be
 * read or does not parse (fail closed). With the in-process reader, null is git's "no such blob or revision"
 * and a failed read throws; without it, git ls-tree tells absent from unreadable.
 */
async function policyAt(deps: GuardDeps, rev: string): Promise<PolicyRule[] | string | null> {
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
  const rules = parseProofPolicy(text)
  return typeof rules === 'string' ? POLICY_FILE + ' at ' + rev.slice(0, 12) + ' does not parse: ' + rules : rules
}

async function guardDiff(base: string, head: string, parents: string[], ctx: PlanContext, deps: GuardDeps, skipProofs = false): Promise<number> {
  const changed = changes(deps, base, head)
  const plans = changed.plans
  const refusals: Refusal[] = changed.paths.includes('AGENTS.md') ? await policyWidening(deps, base, head, plans) : []
  if (changed.paths.includes(POLICY_FILE)) refusals.push(...(await policyWeakening(deps, base, head, plans)))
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
        const policy = basePolicyOf(models, absentAt(deps, base, models))
        return { lower, upper, allow: policy.judges, profiles: policy.profiles, inRange: (sha) => judgedShaInRange(deps, sha, lower, upper, false) }
      })
      const policy = lazy(async (): Promise<ProofClass[] | string> => {
        const rules = await policyAt(deps, base)
        return rules === null ? [] : typeof rules === 'string' ? rules : policyClasses(rules, changed.paths)
      })
      return { lanePaths: () => changed.paths, noDefault: false, globs, exempt, prepare: async () => {}, judgeRange, policy }
    }
    // As in the hook (merge-base || return 1): no default branch or no fork point means
    // no range, so the lane is high-risk and the judge range is unresolved.
    const from = await defaultBranch(deps, ctx)
    const lanePaths = lazy((): string[] | null => {
      // R6: staged paths plus every path since the fork; A...HEAD diffs from merge-base(A, HEAD).
      const since = from === null ? null : deps.git(['diff', '--name-only', from + '...HEAD'])
      if (since !== null && since.code === 0) return [...changed.paths, ...since.stdout.split('\n').filter((p) => p !== '')]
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
    const policy = lazy(async (): Promise<ProofClass[] | string> => {
      const lower = await forkPoint()
      const rules = lower === null ? null : await policyAt(deps, lower)
      return rules === null ? [] : typeof rules === 'string' ? rules : policyClasses(rules, rules.length === 0 ? [] : lanePaths())
    })
    const prepare = lazy(async (): Promise<void> => {
      if (from === null) return
      const upper = deps.reader === undefined ? resolves(deps, 'HEAD^{commit}') : await deps.reader.resolve('HEAD')
      const lower = await forkPoint()
      if (upper === null || lower === null) return
      const models = await readBlob(deps, lower, 'models.json')
      const policy = basePolicyOf(models, absentAt(deps, lower, models))
      range = { lower, upper, allow: policy.judges, profiles: policy.profiles, inRange: (sha) => judgedShaInRange(deps, sha, lower, upper, true) }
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
    const slug = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '')
    // The close move only: completed/<slug>.md arrives in this same diff, added or renamed from this
    // very path; a rename from another plan would carry that plan's lines in place of these.
    const completed = COMPLETED_PLANS_DIR + '/' + slug + '.md'
    if (path.startsWith(ACTIVE_PLANS_DIR + '/') && plans.some((p) => p.path === completed && (p.status === 'A' || (p.status === 'R' && p.from === path)))) continue
    const oldText = await readBlob(deps, base, path)
    if (oldText === null) continue
    const oldParsed = parseBlock(oldText)
    if (oldParsed.ok || (oldParsed.reason === 'absent' && oldShapeEntries(oldText, '## Validation').length > 0)) {
      // git stash refuses a path git rm or git mv already took out of the index; checkout puts it back.
      refusals.push({ field: slug + ' block', rule: 'the plan was deleted; its committed lines are append-only', next: 'git checkout HEAD -- ' + path })
    }
  }
  for (const plan of plans) {
    if (plan.special) {
      const slug = plan.path.slice(plan.path.lastIndexOf('/') + 1).replace(/\.md$/, '')
      refusals.push({ field: slug + ' block', rule: 'a plan is a regular file; this diff makes it, or changes it from, a symlink or gitlink (status ' + plan.status + ')', next: restore(plan.path) })
      continue
    }
    // An emptied plan is judged, not skipped: against a block or Validation entries it is a removal.
    const text = await readBlob(deps, head, plan.path)
    if (text === null) continue
    const oldText = await readOld(deps, base, plan)
    const parsed = parseBlock(text)
    let oldParsed = oldText === null ? null : parseBlock(oldText)
    const slug = plan.path.slice(plan.path.lastIndexOf('/') + 1).replace(/\.md$/, '')
    // migrate in place: the block migrate builds from the old text stands in as the old side, so a
    // byte-identical migrate adds nothing and any other line, field or close is judged as usual.
    const gainsBlock = parsed.ok && oldText !== null && oldText !== '' && oldParsed !== null && !oldParsed.ok && oldParsed.reason === 'absent'
    if (gainsBlock && text.slice(parsed.end) !== oldText) {
      // The old body keeps its history (Validation entries included): a block goes on top of it unchanged.
      refusals.push({ field: slug + ' block', rule: 'a block was added over a changed plan body; the old text stays byte-identical under it (append-only)', next: restore(plan.path) })
      continue
    }
    if (gainsBlock) {
      const { planMigration } = await import('./migrate')
      try {
        oldParsed = { ok: true, block: planMigration(oldText).block, end: 0 }
      } catch (e) {
        // Fail closed: a block migrate would not write is not judged as a new plan over old history.
        refusals.push({
          field: slug + ' block',
          rule: 'a block was added over an old-shape plan that zhrn plan migrate refuses (' + (e instanceof Error ? e.message : String(e)) + ')',
          next: restore(plan.path) + ', fix the old plan by hand, then zhrn plan migrate --plan ' + slug,
        })
        continue
      }
    }
    const known = new Set<string>()
    const sides: Set<string>[] = []
    for (const parent of mergeParents()) {
      const theirs = await readOld(deps, parent, plan)
      // A parent without the plan is still a side: it holds no line.
      const block = theirs === null ? null : parseBlock(theirs)
      // An old-shape parent's entries are known, but they are not record lines: its side of the block rules is empty.
      const entries = block === null || theirs === null ? [] : block.ok ? block.block.records.map((r) => serializeRecord(r)) : oldShapeEntries(theirs, '## Validation')
      for (const line of entries) known.add(line)
      sides.push(new Set(block !== null && block.ok ? entries : []))
    }
    // The lane and judge rules apply to judged lines only: a plan that adds none costs no further git read.
    const oldRecords = new Set(oldParsed !== null && oldParsed.ok ? oldParsed.block.records.map((r) => serializeRecord(r)) : [])
    const judged = !parsed.ok || parsed.block.records.some((r) => r.kind === 'v' && r.verdict !== 'BLOCKED' && r.verdict !== 'UNBLOCKED' && !oldRecords.has(serializeRecord(r)) && !known.has(serializeRecord(r)))
    if (judged && gate === null) gate = await buildGate()
    const built = gate
    // R8 reads the judge range for a high-risk lane or a mode-full line only.
    const laneOf = (declared: Lane): Lane => (built === null || declared === 'high-risk' ? 'high-risk' : raiseLane(declared, built.lanePaths(), built.globs, built.exempt))
    const needsJudgeRange = parsed.ok
      ? laneOf(parsed.block.lane) === 'high-risk' || parsed.block.records.some((r) => r.kind === 'v' && r.mode === 'full')
      : oldShapeNeedsJudgeRange(oldText ?? '', text, known, laneOf)
    if (built !== null && needsJudgeRange) {
      await built.prepare()
    }
    const policyNeed = built === null ? [] : await built.policy()
    const env: RuleEnv = {
      path: plan.path,
      // Not built means no judged line was seen; both fail closed should a rule ask anyway.
      effectiveLane: laneOf,
      noDefaultBranch: built !== null && built.noDefault,
      judgeRange: () => (built === null ? none : built.judgeRange()),
      runProof: deps.runProof,
      skipProofs,
      known,
      parents: sides,
      activeCopy: false,
      say: ctx.stdout,
      proofPolicy: () => policyNeed,
    }
    if (!parsed.ok) {
      if (parsed.reason === 'malformed') {
        refusals.push({ field: slug + ' ' + parsed.field, rule: 'line ' + parsed.line + ': ' + parsed.rule, next: restore(plan.path) })
      } else if (oldParsed !== null && oldParsed.ok) {
        refusals.push({ field: slug + ' block', rule: 'the zhrn-plan block was removed', next: restore(plan.path) })
      } else {
        refusals.push(...checkOldShape(oldText ?? '', text, env))
      }
      continue
    }
    if (plan.path.startsWith(COMPLETED_PLANS_DIR + '/')) {
      env.activeCopy = (await readBlob(deps, head, ACTIVE_PLANS_DIR + '/' + slug + '.md')) !== null
    }
    refusals.push(...checkBlock(oldParsed !== null && oldParsed.ok ? oldParsed.block : null, parsed.block, env, text))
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
  for (const plan of changes(deps, 'HEAD', INDEX).plans) {
    const text = await readBlob(deps, INDEX, plan.path)
    const parsed = text === null ? null : parseBlock(text)
    if (parsed === null || !parsed.ok) continue
    const oldText = await readOld(deps, 'HEAD', plan)
    const old = oldText === null ? null : parseBlock(oldText)
    const slug = plan.path.slice(plan.path.lastIndexOf('/') + 1).replace(/\.md$/, '')
    trailers.push({ slug, phase: trailerPhase(old !== null && old.ok ? old.block : null, parsed.block) })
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
    return { code: result.exitCode, stdout: result.stdout.toString() }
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
    runProof(command) {
      // The 300 s bound is defensive: a hung proof must not hold the commit forever. The proof gets
      // no GIT_* variable: a hook's GIT_DIR or GIT_INDEX_FILE would steer the git commands of the
      // proof's own fixture repositories into this repository; from the root git finds it anyway.
      const proofEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('GIT_')))
      const result = Bun.spawnSync(['sh', '-c', command], { cwd: root(), env: proofEnv, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: 300_000 })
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
