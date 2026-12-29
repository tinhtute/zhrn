// The one reader of plan state: the block (block.ts) plus the Goal, Log and
// Validation sections of the body. Verbs, guard, merge and migrate read plans
// through it. A body section is scanned on its first call, so a reader of the
// block alone (next, status, gate, trailer) never pays for the body. It must not
// import guard.ts: `next` would load the guard.
//
// Text may be UTF-8 or latin1 (one character per byte, as the verbs read it), but
// the contract hash covers the bytes of the file, so it needs latin1.

import { createHash } from 'node:crypto'
import { currentProofSet, lastVLine, parseBlock, proofSetHash } from './block'
import { ACTIVE_PLANS_DIR, COMPLETED_PLANS_DIR } from './types'
import type { AnswerLine, Ask, Block, BlockError, Contract, Lane, ProofClass, ProofSet, Verdict, VLine } from './types'

/** `  - R1: <text> | acceptance: \`<cmd>\`; \`<cmd>\` | source: <source>` */
export interface Requirement {
  id: string
  text: string
  /** The backticked commands of its `acceptance:` part. */
  checks: string[]
  source: string | null
}

export interface Goal {
  /** The lines after `## Goal` up to the next `## `, trailing blank lines dropped; no final line break. */
  bytes: string
  /** The 1-based line in the file of a second `## Goal`, in any spelling, or of a section heading that holds requirements: no reader looks into it. Null without one. */
  second: number | null
  /** The 1-based line in the file of the first line that looks like a requirement and is in none of `requirements`; null without one. */
  unread: number | null
  outcome: string | null
  successSignal: string | null
  requirements: Requirement[]
  nonGoals: string[]
}

/** One `- ` entry of a `## Log` section. The parsed fields are null (text: the whole entry) unless it has the `zstack-cli plan log` shape. */
export interface LogEntry {
  /** 1-based, in the file. */
  line: number
  /** The entry with its continuation lines, trailing whitespace trimmed. */
  raw: string
  at: string | null
  phase: string | null
  task: string | null
  kind: string | null
  text: string
}

/** One `- ` entry of a `## Validation` section. */
export interface ValidationEntry {
  /** 1-based, in the file. */
  line: number
  raw: string
  /** The word after `phase` on its first line, backticks dropped. */
  phase: string | null
  /** What follows the last `<name>:` on its first `  - <name>:` line, trimmed, backticks dropped; null without one. Only LF ends a line. */
  field(name: string): string | null
}

/** stale: the last v line approved an older proof set. changes: it asked for changes. */
export type PhaseStatus = 'open' | 'blocked' | 'stale' | 'changes' | 'done'

export interface PhaseState {
  name: string
  after: string[]
  /** The current proof set. */
  set: ProofSet | null
  /** The v line in effect. */
  last: VLine | null
  status: PhaseStatus
}

/** Lazy: a section is scanned on first call. Also serves block-less text. */
export interface PlanBody {
  goal(): Goal | null
  /** Entries of every section headed exactly `## Log`. */
  log(): LogEntry[]
  /** Entries of every section headed exactly `## Validation`. */
  validation(): ValidationEntry[]
}

export interface Plan extends PlanBody {
  block: Block
  /** Offset just past the block: the body is text.slice(end). */
  end: number
  phases(): PhaseState[]
  phase(name: string): PhaseState | null
}

/** Proof classes an approvable line needs, by lane. */
export const REQUIRED_CLASSES: Record<Lane, readonly ProofClass[]> = {
  tiny: ['output'],
  normal: ['output', 'unit'],
  'high-risk': ['output', 'unit', 'integration'],
}

// ── Block state ─────────────────────────────────────────────────────────────

export function approvable(verdict: Verdict): boolean {
  return verdict === 'APPROVED' || verdict === 'APPROVE_WITH_REQUESTS'
}

/** The phase's last v line is approvable and judged the current proof set. */
export function phaseDone(block: Block, phase: string): boolean {
  const last = lastVLine(block, phase)
  const set = currentProofSet(block, phase)
  return last !== null && set !== null && approvable(last.verdict) && last.proofHash === proofSetHash(set)
}

function phaseStatus(block: Block, phase: string): PhaseStatus {
  const last = lastVLine(block, phase)
  if (last === null || last.verdict === 'UNBLOCKED') return 'open'
  if (last.verdict === 'BLOCKED') return 'blocked'
  if (!approvable(last.verdict)) return 'changes'
  return phaseDone(block, phase) ? 'done' : 'stale'
}

/** Every phase with its state, in plan order. */
export function phaseStates(block: Block): PhaseState[] {
  return block.phases.map(({ name, after }) => ({ name, after, set: currentProofSet(block, name), last: lastVLine(block, name), status: phaseStatus(block, name) }))
}

// ── Contract ────────────────────────────────────────────────────────────────

/**
 * The hash an `a` line carries: the first 12 hex characters of SHA-256 over the bytes
 * of the until line, the roles line and every Goal line, each with its line break,
 * trailing blank lines dropped. Throws on a Goal that was not read as latin1.
 */
export function contractHash(contract: Contract, goal: Goal): string {
  if (/[^\0-\xff]/.test(goal.bytes)) throw new Error('the contract hash needs plan text read as latin1')
  return createHash('sha256').update(`until: ${contract.until}\nroles: ${contract.decides} ${contract.accepts}\n${goal.bytes}\n`, 'latin1').digest('hex').slice(0, 12)
}

/** The answer in effect: the ask's `a` line with the highest seq, or null. */
export function lastAnswer(block: Block, ask: Ask): AnswerLine | null {
  let last: AnswerLine | null = null
  for (const record of block.records) {
    if (record.kind === 'a' && record.ask === ask && (last === null || record.seq > last.seq)) last = record
  }
  return last
}

/** The answer in effect is a yes to the Goal, until and roles as they are now. Always false with two `## Goal` sections. */
export function answered(plan: Plan, ask: Ask): boolean {
  const { contract } = plan.block
  const goal = plan.goal()
  const last = lastAnswer(plan.block, ask)
  return contract !== null && goal !== null && goal.second === null && last?.answer === 'yes' && last.contractHash === contractHash(contract, goal)
}

/**
 * What the last deploy yes was used for: its last `deploying` or `live` line, in block order. Null when nothing came
 * after that yes, so it still lets one deploy go.
 */
export function sinceDeploy(block: Block): AnswerLine | null {
  let last: AnswerLine | null = null
  for (const r of block.records) {
    if (r.kind !== 'a') continue
    if (r.ask === 'live' || r.ask === 'deploying') last = r
    else if (r.ask === 'deploy' && r.answer === 'yes') last = null
  }
  return last
}

/** Whether `by` may answer the ask. Deploy, deploying and live exist only when until is live; `agent` alone writes the last two, by deploying and by running the check. */
export function mayAnswer(contract: Contract, ask: Ask, by: string): boolean {
  if (ask === 'goal') return by === contract.decides || by === 'agent'
  if (ask === 'accept') return by === contract.accepts
  return contract.until === 'live' && by === (ask === 'deploy' ? contract.decides : 'agent')
}

/**
 * The paths that differ at `sha` from the commit of the deploy yes or of the accept yes,
 * this plan's own file left out: empty means `sha` is what was approved. Null is a refusal:
 * one of the two is not a current yes, or `diff` returned null because git cannot
 * resolve a commit. `diff` lists both paths of a rename.
 */
export function changedSinceApproval(plan: Plan, slug: string, sha: string, diff: (from: string, to: string) => string[] | null): string[] | null {
  const changed = new Set<string>()
  for (const ask of ['deploy', 'accept'] as const) {
    const approved = answered(plan, ask) ? lastAnswer(plan.block, ask) : null
    const paths = approved === null ? null : diff(approved.sha, sha)
    if (paths === null) return null
    for (const path of besidesPlan(slug, paths)) changed.add(path)
  }
  return [...changed].sort()
}

/** These paths without the plan's own file, open or completed. */
const besidesPlan = (slug: string, paths: string[]): string[] => paths.filter((path) => ![ACTIVE_PLANS_DIR, COMPLETED_PLANS_DIR].some((dir) => path === `${dir}/${slug}.md`))

/**
 * What differs at `sha` from the code a judge saw: empty when the last verdict of some phase is on exactly that code,
 * else the shortest difference and its phase. The order of the lines does not count, since a merge sorts them. Null: git
 * can resolve no judged commit.
 */
export function changedSinceGate(plan: Plan, slug: string, sha: string, diff: (from: string, to: string) => string[] | null): { phase: string; paths: string[] } | null {
  let least: { phase: string; paths: string[] } | null = null
  for (const { name, last } of plan.phases()) {
    const all = last === null || last.judgedSha === null ? null : diff(last.judgedSha, sha)
    const paths = all === null ? null : besidesPlan(slug, all)
    if (paths !== null && (least === null || paths.length < least.paths.length)) least = { phase: name, paths }
  }
  return least
}

// ── Body ────────────────────────────────────────────────────────────────────

function once<T>(read: () => T): () => T {
  let held: { value: T } | null = null
  return () => (held ??= { value: read() }).value
}

const logLine = (dash: string): RegExp => new RegExp(`^- (\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z) ${dash} (?=\\S)([^\\s/]*)(?:/(\\S*))? ${dash} (\\S+) ${dash} ([^]*)$`)
const CHARS = logLine('—')
const BYTES = logLine('\xe2\x80\x94')

function logEntry(form: RegExp, line: number, raw: string): LogEntry {
  const [, at = null, phase = null, task = null, kind = null, text = raw.slice(2)] = form.exec(raw) ?? []
  return { line, raw, at, phase, task, kind, text }
}

function validationEntry(line: number, raw: string): ValidationEntry {
  const plain = raw.replace(/`/g, '')
  // "phase" as a word on the first line: "multiphase foo" or "sub-phase foo" names no phase.
  const phase = /(?:^|[^\w-])phase (\S+)/.exec(plain.split('\n', 1)[0] as string)?.[1] ?? null
  return { line, raw, phase, field: (name) => plain.split('\n').find((sub) => new RegExp(`^\\s{2,}- ${name}:`).test(sub))?.replace(new RegExp(`^.*${name}:`), '').trim() ?? null }
}

function requirement(item: string): Requirement | null {
  const m = /^(R\d+):\s*(.*)$/.exec(item)
  if (m === null) return null
  const [rest = '', source = null] = (m[2] as string).split(/\s\|\s+source:\s*/)
  const [text = '', acceptance = '', ...more] = rest.split(/\s(?:\|\s+)?acceptance:\s*/)
  // Two parts, or an odd backtick because a split fell inside a command: which commands were meant is not known. None is given, which lock refuses.
  const unsure = more.length > 0 || acceptance.split('`').length % 2 === 0
  const checks = unsure ? [] : [...acceptance.matchAll(/`([^`]+)`/g)].map((c) => c[1] as string)
  return { id: m[1] as string, text, checks, source }
}

/** How a line that a person reads as a requirement starts, in any bullet, spelling or case. */
const LOOKS = /^[\W_]*r\d+[^:]*:/i
/** The acceptance: parts of a line, outside its code spans. */
const acceptances = (line: string): number => (line.replace(/`[^`]*`/g, '`').match(/\bacceptance\W{0,3}:/gi) ?? []).length
/** A wrapped line of a requirement: indented text that starts with no bullet, number, heading, quote or next requirement. \xe2 is the first byte of a typographic bullet; with /i it would equal \xc2. */
const WRAP = /^ {3,}(?=\S)(?!(?:[^\w\s`"'(|\x80-\xe1\xe3-\u1fff]\S{0,2}|\d+[.)])\s|[\W_]*[Rr]\d).+$/

/** above: the lines of the file before the first of `lines`. */
function parseGoal(lines: string[], second: number | null, above: number): Goal {
  // `- key: value` with `  - item` lines below it; any other line continues the one above.
  const keys = new Map<string, string[]>()
  let items: string[] = []
  // The acceptance: parts of the open item of the requirements list; null outside the list.
  let parts: number | null = null
  let unread: number | null = null
  for (const [i, line] of lines.entries()) {
    if (line.trim() === '') continue
    const key = /^- ([\w-]+):\s*(.*)$/.exec(line)
    const item = /^ {2}- (.*)$/.exec(line)
    let read = true
    if (key?.[1] === 'requirements') {
      read = key[2] === '' && !keys.has('requirements')
      parts = 0
    } else if (key !== null || parts === null) {
      // Outside the list nothing may look like a requirement.
      read = !LOOKS.test(line) && !/^[\W_]*r\d+[\W_]*:/i.test(key?.[2] ?? '') && !/\bacceptance\W{0,3}:.*\0/i.test(line.replace(/`[^`]*`/g, '\0'))
      parts = null
    } else {
      // In it every line is an `  - R<n>:` item or wraps one, with one acceptance: part.
      read = item !== null ? requirement(item[1] as string) !== null : items.length > 1 && WRAP.test(line)
      parts = (item !== null ? 0 : parts) + acceptances(line)
      read &&= parts <= 1
    }
    if (!read) unread ??= above + i + 1
    if (key !== null) keys.set(key[1] as string, (items = [key[2] as string]))
    else if (item !== null) items.push(item[1] as string)
    else if (items.length > 0) items.push(`${items.pop()} ${line.trim()}`.trim())
  }
  const value = (key: string): string | null => keys.get(key)?.[0] || null
  const listed = (key: string): string[] => keys.get(key)?.slice(1) ?? []
  return {
    bytes: lines.join('\n').replace(/(?:\n[^\S\n]*)+$/, ''),
    second,
    unread,
    outcome: value('outcome'),
    successSignal: value('success_signal'),
    requirements: listed('requirements').map(requirement).filter((r) => r !== null),
    nonGoals: listed('non-goals'),
  }
}

/** The sections of text from offset `from` on: a block's end, or 0 for a plan without a block. */
export function readBody(text: string, from: number): PlanBody {
  const lines = once(() => text.slice(from).split('\n'))
  const entries = <T>(heading: string, make: (line: number, raw: string) => T): T[] => {
    const above = text.slice(0, from).split('\n').length
    const found: { line: number; raw: string }[] = []
    let inside = false
    let open = false
    for (const [i, line] of lines().entries()) {
      if (line.startsWith('## ')) {
        inside = line === heading
        open = false
      } else if (inside && line.startsWith('- ')) {
        found.push({ line: above + i, raw: line })
        open = true
      } else if (open) {
        ;(found[found.length - 1] as { raw: string }).raw += `\n${line}`
      }
    }
    return found.map((entry) => make(entry.line, entry.raw.trimEnd()))
  }
  return {
    goal: once(() => {
      const start = lines().indexOf('## Goal')
      if (start === -1) return null
      const second = lines().findIndex((line, i) => i !== start && /^##\s+(?:(?:goal|requirement)s?\b|.*\bacceptance\W{0,3}:)/i.test(line))
      const above = text.slice(0, from).split('\n').length
      const rest = lines().slice(start + 1)
      const end = rest.findIndex((line) => line.startsWith('## '))
      return parseGoal(end === -1 ? rest : rest.slice(0, end), second === -1 ? null : above + second, above + start)
    }),
    log: once(() => {
      // Text read one character per byte spells the dash as three characters; in any other text those three are not a dash.
      const form = /[^\0-\xff]/.test(text) ? CHARS : BYTES
      return entries('## Log', (line, raw) => logEntry(form, line, raw))
    }),
    validation: once(() => entries('## Validation', validationEntry)),
  }
}

export function readPlan(text: string): { ok: true; plan: Plan } | BlockError {
  const parsed = parseBlock(text)
  if (!parsed.ok) return parsed
  const { block, end } = parsed
  const phases = once(() => phaseStates(block))
  return { ok: true, plan: { ...readBody(text, end), block, end, phases, phase: (name) => phases().find((ph) => ph.name === name) ?? null } }
}
