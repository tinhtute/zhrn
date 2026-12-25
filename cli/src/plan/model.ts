// The one reader of plan state: the block (block.ts) plus the Goal, Log and
// Validation sections of the body. Verbs, guard, merge and migrate read plans
// through it. A body section is scanned on its first call, so a reader of the
// block alone (next, status, gate, trailer) never pays for the body. It must not
// import guard.ts: `next` would load the guard.
//
// Text may be UTF-8 or latin1 (one character per byte, as the verbs read it).

import { currentProofSet, lastVLine, parseBlock, proofSetHash } from './block'
import type { Block, BlockError, Lane, ProofClass, ProofSet, Verdict, VLine } from './types'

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
  outcome: string | null
  successSignal: string | null
  requirements: Requirement[]
  nonGoals: string[]
}

/** One `- ` entry of a `## Log` section. The parsed fields are null (text: the whole entry) unless it has the `zhrn plan log` shape. */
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
  const [text = '', acceptance = ''] = rest.split(/\s(?:\|\s+)?acceptance:\s*/)
  return { id: m[1] as string, text, checks: [...acceptance.matchAll(/`([^`]+)`/g)].map((c) => c[1] as string), source }
}

function parseGoal(lines: string[]): Goal {
  // `- key: value` with `  - item` lines below it; any other line continues the one above.
  const keys = new Map<string, string[]>()
  let items: string[] = []
  for (const line of lines) {
    const key = /^- ([\w-]+):\s*(.*)$/.exec(line)
    const item = /^ {2}- (.*)$/.exec(line)
    if (key !== null) keys.set(key[1] as string, (items = [key[2] as string]))
    else if (item !== null) items.push(item[1] as string)
    else if (line.trim() !== '' && items.length > 0) items.push(`${items.pop()} ${line.trim()}`.trim())
  }
  const value = (key: string): string | null => keys.get(key)?.[0] || null
  const listed = (key: string): string[] => keys.get(key)?.slice(1) ?? []
  return {
    bytes: lines.join('\n').replace(/(?:\n[^\S\n]*)+$/, ''),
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
      const rest = lines().slice(start + 1)
      const end = rest.findIndex((line) => line.startsWith('## '))
      return parseGoal(end === -1 ? rest : rest.slice(0, end))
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
