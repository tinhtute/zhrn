// `zstack-cli plan migrate`: the one reader of the old five-section plan shape (R12, Q12).
//
// It builds the state block from the old body and puts it in front of the
// original text, so the migrated file is serializeBlock(block) + original and
// stripping the block (text.slice(parseBlock(text).end)) gives the original
// bytes back. Nothing in the body changes. Its Log and Validation sections are
// read through model.ts; only this file knows the old frontmatter and phase lines.
//
// Sources (orchestrator decisions MG1–MG4, 2026-12-05):
//   lane    the old frontmatter's `lane:` line
//   phases  `- phase_slug: \`name\`` lines, in file order; `after:` from `depends_on:`
//   p seq 1 proofs: the backticked sub-bullets of the phase's latest Validation
//           entry, else the backtick spans of its `phase check:` line (verbatim,
//           even a span that is not a command); classes: that entry's
//           `proof_classes:`, else the lane default
//   v lines one per Validation entry naming a declared phase, seq in file order;
//           proofHash = proofSetHash of the p seq-1 set written here (never stale)
//   base    `baseline: <sha> ... rc=<n>` Log lines: one SHA → that SHA with the
//           first non-zero rc (else 0); several SHAs → the last line
// What the old text does not say is reported, never invented: an entry without
// a verdict, mode, judge, judge_model or judged_sha gets no v line, and an old
// `status: completed` gets no close line (its SHA is not in the file).

import { BASELINE } from './baseline'
import { afterCycle, proofSetHash, serializeBlock } from './block'
import { readBody, readPlan, REQUIRED_CLASSES } from './model'
import { FULL_SHA, JUDGES, LANES, MODES, PROOF_CLASSES, type Block, type Lane, type Phase, type ProofClass, type ProofSet, type VLine } from './types'

/** The old plan cannot be migrated; field and rule read like a Refusal. */
export class MigrateError extends Error {
  constructor(
    readonly field: string,
    readonly rule: string,
  ) {
    super(`${field}: ${rule}`)
    this.name = 'MigrateError'
  }
}

export interface Migration {
  /** The migrated text: the block, then the original text unchanged. */
  text: string
  block: Block
  /** One line per thing the old text left unsaid; empty when nothing was skipped. */
  issues: string[]
}

const NAME = /^[a-z0-9][a-z0-9-]*$/
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const PRINTABLE = /^[\x20-\x7e]+$/

interface OldPhase {
  name: string
  line: number
  dependsOn: string[]
  checkSpans: string[]
}

/** A Validation entry as migrate reads it: its sub-bullets end at the first other line that is not blank. */
interface OldEntry {
  line: number
  head: string
  subs: string[]
}

function spans(text: string): string[] {
  return [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1] as string)
}

interface OldPlan {
  lane: string | null
  status: string | null
  phases: OldPhase[]
  entries: OldEntry[]
  baselines: { sha: string; rc: number }[]
}

/** The value of the first sub-bullet `- key:`, null without one. */
function field(subs: string[], key: string): string | null {
  for (const sub of subs) {
    const match = sub.replace(/`/g, '').match(new RegExp(`^\\s{2,}- ${key}:\\s*(.*)$`))
    if (match) return (match[1] as string).trim()
  }
  return null
}

/** The sub-bullet lines at the top of rest, blank lines skipped. */
function subsOf(rest: string[]): string[] {
  const lines = rest.filter((line) => line.trim() !== '')
  const end = lines.findIndex((line) => !/^\s{2,}\S/.test(line))
  return end === -1 ? lines : lines.slice(0, end)
}

const SLUG = /^- phase_slug: `([^`]+)`/

function readOld(text: string): OldPlan {
  const lines = text.split('\n')
  const close = lines[0] === '---' ? lines.indexOf('---', 1) : -1
  const header = (key: string): string | null => lines.slice(1, Math.max(close, 1)).filter((line) => line.startsWith(`${key}:`)).at(-1)?.slice(key.length + 1).trim() ?? null
  const phases: OldPhase[] = []
  let phase: OldPhase | null = null
  for (const [index, line] of lines.entries()) {
    if (index <= close) continue
    const slug = line.match(SLUG)
    if (slug) {
      phase = { name: slug[1] as string, line: index + 1, dependsOn: [], checkSpans: [] }
      phases.push(phase)
      continue
    }
    if (/^\S/.test(line)) phase = null
    if (phase === null) continue
    const depends = line.match(/^ {2}- .*\bdepends_on:\s*(.*)$/)
    if (depends) {
      const value = (depends[1] as string).replace(/`/g, '').split('|')[0] as string
      phase.dependsOn = value.split(',').map((name) => name.trim()).filter((name) => name !== '' && name !== 'none')
    }
    const check = line.match(/^ {2}- phase check:\s*(.*)$/)
    if (check) phase.checkSpans = spans(check[1] as string)
  }
  // model.ts reads the sections, on lines that keep their numbers: old plans may have spaces around a section
  // name, and a frontmatter or phase line is never part of a section.
  const read = lines.map((line, index) => (index <= close || SLUG.test(line) ? '' : line.replace(/^## \s*(Log|Validation)\s*$/, '## $1')))
  const body = readBody(read.join('\n'), 0)
  const baselines = body.log().map(({ line }) => BASELINE.exec(lines[line - 1] as string)).filter((match) => match !== null)
  return {
    lane: header('lane'),
    status: header('status'),
    phases,
    entries: body.validation().map(({ line }) => ({ line, head: lines[line - 1] as string, subs: subsOf(read.slice(line)) })),
    baselines: baselines.map((match) => ({ sha: match[1] as string, rc: Number(match[2]) })),
  }
}

function classesOf(subs: string[]): ProofClass[] | null {
  const listed = (field(subs, 'proof_classes') ?? '').replace(/\(.*/, '').split(',').map((name) => name.trim())
  const classes = PROOF_CLASSES.filter((name) => listed.includes(name))
  return classes.length > 0 ? classes : null
}

function entryProofs(subs: string[]): string[] {
  // Same rule as the old hook (zhrn_entry_proofs): a sub-bullet that opens with a backticked command.
  return subs.map((sub) => sub.match(/^\s{2,}- `([^`]+)`/)).filter((match) => match !== null).map((match) => match[1] as string)
}

/**
 * The lane an old plan names in its frontmatter, or above its first section without a closed one; null when none; one zstack-cli does not know counts as high-risk.
 * Read more loosely than migrate reads a header (case, quotes, comments, CRLF): the highest counts.
 */
export function oldLane(text: string): Lane | null {
  const top = /^\W*?---[ \t]*\r?\n([^]*?\r?\n)---[ \t]*(?:\r?\n|$)/.exec(text)?.[1] ?? (`\n${text}`.split('\n##')[0] as string)
  const values = [...top.matchAll(/^[^\w#]*lane\W*?:(.*)$/gim)].map((match) => (match[1] as string).replace(/\s#.*/, '').replace(/[\s"'`*.,\xc2]/g, '').toLowerCase())
  const ranks = values.filter((value) => value !== '').map((value) => ((LANES as readonly string[]).includes(value) ? LANES.indexOf(value as Lane) : LANES.length - 1))
  return LANES[Math.max(...ranks)] ?? null
}

/** A block over old text may raise its lane, never lower it. */
export const lowersLane = (text: string, lane: Lane): boolean => LANES.indexOf(lane) < LANES.indexOf(oldLane(text) ?? 'tiny')

/** The old text holds no phase and no verdict, in any spelling, and body keeps its decision and blocked entries whole: `zstack-cli plan new` may write the block over it. */
export function noHistory(text: string, body: string): boolean {
  if (/phase_slug|verdict\W*[:|]/i.test(text) || readOld(text).entries.length > 0) return false
  // An entry runs to the next line at the left edge. A Goal line that only speaks of a decision is no entry.
  const entries = text.split(/\n(?=\S|\s*\n)/).filter((entry) => /^\W*(?:\d{4}-\d\d-\d\d.*\b)?(?:decision|blocked)\b/im.test(entry))
  return entries.every((entry) => `\n${body}\n`.includes(`\n${entry.replace(/\n+$/, '')}\n`))
}

/** Builds the block from an old-shape plan. Throws MigrateError when no valid block can be built. */
export function planMigration(text: string): Migration {
  const existing = readPlan(text)
  if (existing.ok || existing.reason !== 'absent') {
    throw new MigrateError('block', 'the plan already opens with a zhrn-plan block')
  }
  const old = readOld(text)
  const issues: string[] = []
  const lane = old.lane
  if (lane === null || !(LANES as readonly string[]).includes(lane)) {
    throw new MigrateError('lane', `old frontmatter needs lane: ${LANES.slice(LANES.indexOf(oldLane(text) ?? 'tiny')).join('|')}`)
  }
  const laneValue = lane as Lane
  if (old.phases.length === 0) throw new MigrateError('phase', 'no - phase_slug: line')
  const names = new Set<string>()
  for (const phase of old.phases) {
    if (!NAME.test(phase.name)) throw new MigrateError('phase', `line ${phase.line}: ${phase.name} must match [a-z0-9][a-z0-9-]*`)
    if (names.has(phase.name)) throw new MigrateError('phase', `line ${phase.line}: ${phase.name} is declared twice`)
    names.add(phase.name)
  }

  const phases: Phase[] = old.phases.map((phase) => {
    const after: string[] = []
    for (const name of phase.dependsOn) {
      if (!names.has(name) || name === phase.name) issues.push(`line ${phase.line}: phase ${phase.name}: depends_on ${name} is not another declared phase; left out of after:`)
      else if (!after.includes(name)) after.push(name)
    }
    return { name: phase.name, after }
  })

  // Validation entries that name a declared phase, in file order.
  const byPhase = new Map<string, OldEntry[]>()
  const owned: { entry: OldEntry; phase: string }[] = []
  for (const entry of old.entries) {
    const named = entry.head.match(/\bphase `([^`]+)`/)
    if (!named) {
      const verdict = /\bverdict:/.test(entry.head.replace(/`/g, '')) ? '' : ' and no verdict: field'
      issues.push(`line ${entry.line}: Validation entry names no phase \`<name>\`${verdict}; no v line`)
      continue
    }
    const phase = named[1] as string
    if (!names.has(phase)) {
      issues.push(`line ${entry.line}: Validation entry names undeclared phase ${phase}; no v line`)
      continue
    }
    owned.push({ entry, phase })
    byPhase.set(phase, [...(byPhase.get(phase) ?? []), entry])
  }

  const sets = new Map<string, ProofSet>()
  for (const phase of old.phases) {
    const latest = byPhase.get(phase.name)?.at(-1)
    const fromEntry = latest ? entryProofs(latest.subs) : []
    const candidates = fromEntry.length > 0 ? fromEntry : phase.checkSpans
    const proofs: string[] = []
    for (const proof of candidates) {
      if (proof !== proof.trim() || !PRINTABLE.test(proof)) issues.push(`phase ${phase.name}: proof ${JSON.stringify(proof)} is not printable ASCII without a tab or edge space; left out`)
      else proofs.push(proof)
    }
    if (proofs.length === 0) throw new MigrateError('p.proofs', `phase ${phase.name} has no backticked proof`)
    const classes = (latest ? classesOf(latest.subs) : null) ?? [...REQUIRED_CLASSES[laneValue]]
    sets.set(phase.name, { kind: 'p', phase: phase.name, seq: 1, classes, proofs })
  }

  const vLines: VLine[] = []
  const seqs = new Map<string, number>()
  for (const { entry, phase } of owned) {
    const head = entry.head.replace(/`/g, '')
    const verdict = head.match(/\bverdict:\s*(APPROVED|APPROVE_WITH_REQUESTS|REQUEST_CHANGES)\b/)?.[1]
    const mode = head.match(/\bmode:\s*([a-z-]+)/)?.[1]
    const judge = field(entry.subs, 'judge')?.split(/\s/)[0]
    const judgeModel = field(entry.subs, 'judge_model')?.split(/\s/)[0]
    const judgedSha = field(entry.subs, 'judged_sha')?.split(/\s/)[0]
    const missing: string[] = []
    if (verdict === undefined) missing.push('verdict')
    if (mode === undefined || !(MODES as readonly string[]).includes(mode)) missing.push('mode')
    if (judge === undefined || !(JUDGES as readonly string[]).includes(judge)) missing.push('judge')
    if (judgeModel === undefined || !MODEL.test(judgeModel)) missing.push('judge_model')
    if (judgedSha === undefined || !FULL_SHA.test(judgedSha)) missing.push('judged_sha')
    if (missing.length > 0) {
      issues.push(`line ${entry.line}: Validation entry for phase ${phase} has no valid ${missing.join(', ')}; no v line`)
      continue
    }
    const seq = (seqs.get(phase) ?? 0) + 1
    seqs.set(phase, seq)
    vLines.push({
      kind: 'v',
      phase,
      seq,
      verdict: verdict as VLine['verdict'],
      mode: mode as VLine['mode'],
      judge: judge as VLine['judge'],
      judgeModel: judgeModel as string,
      judgedSha: judgedSha as string,
      proofHash: proofSetHash(sets.get(phase) as ProofSet),
    })
  }

  let base: Block['base'] = null
  if (old.baselines.length > 0) {
    const shas = new Set(old.baselines.map((line) => line.sha))
    if (shas.size === 1) {
      const first = old.baselines[0] as { sha: string; rc: number }
      base = { sha: first.sha, rc: old.baselines.find((line) => line.rc !== 0)?.rc ?? 0 }
    } else {
      base = old.baselines.at(-1) as { sha: string; rc: number }
    }
    if (base.rc > 255) {
      issues.push(`baseline rc=${base.rc} is above 255; base left out`)
      base = null
    }
  } else {
    issues.push('no baseline: line in ## Log; base left out')
  }
  if (old.status === 'completed') issues.push('status: completed, but the close SHA is not in the file; no close line')

  const cycle = afterCycle(phases)
  if (cycle !== null) throw new MigrateError('after', `depends_on cycle through ${cycle}`)
  const block: Block = { version: 1, lane: laneValue, base, contract: null, phases, records: [...sets.values(), ...vLines] }
  return { text: serializeBlock(block) + text, block, issues }
}

/** The migrated text: the block built from the old shape, then the original text unchanged. */
export function migrate(text: string): string {
  return planMigration(text).text
}

/** What migrate skipped because the old text did not say it. */
export function migrateReport(text: string): string[] {
  return planMigration(text).issues
}
