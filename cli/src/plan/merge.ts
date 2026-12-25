// `zhrn plan merge %O %A %B %P`: the git merge driver for plans (R11, Q24, Q27).
// The block is merged as a set: the result holds every record of both sides,
// keyed by (kind, phase or ask, seq), in one canonical order, so it depends on the
// set alone and not on which side is %A. Answers keep the order they were given in. The body goes through
// `git merge-file`. No top-level await: the binary is built with --bytecode.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isEndLine, serializeBlock } from './block'
import { readPlan } from './model'
import { EXIT } from './types'
import type { AnswerLine, Base, Block, BlockRecord, Contract, EndLine, Phase, Refusal } from './types'

// ── Block union (pure) ──────────────────────────────────────────────────────

export type BlockMerge = { ok: true; block: Block } | { ok: false; field: string; rule: string }

const topic = (r: Exclude<BlockRecord, EndLine>): string => (r.kind === 'a' ? r.ask : r.phase)

/** The identity of a record: `p` and `v` lines each count seq per phase; a plan ends once, so close and abandon share one key. */
export function recordKey(r: BlockRecord): string {
  return isEndLine(r) ? 'close' : `${r.kind}\t${topic(r)}\t${r.seq}`
}

/** Field-by-field text of a record; equal text means the lines serialize to equal bytes. */
function recordText(r: BlockRecord): string {
  switch (r.kind) {
    case 'p':
      return JSON.stringify(['p', r.phase, r.seq, r.classes, r.proofs])
    case 'v':
      return JSON.stringify(['v', r.phase, r.seq, r.verdict, r.mode, r.judge, r.judgeModel, r.judgedSha, r.proofHash])
    case 'a':
      return JSON.stringify(['a', r.ask, r.seq, r.answer, r.by, r.sha, r.contractHash])
    case 'close':
      return JSON.stringify(['close', r.sha])
    case 'abandon':
      return JSON.stringify(['abandon', r.sha, r.reason])
  }
}

function recordName(r: BlockRecord): string {
  return isEndLine(r) ? 'close' : `${topic(r)} ${r.kind} seq ${r.seq}`
}

const baseText = (b: Base | null): string => (b === null ? 'null' : JSON.stringify([b.sha, b.rc]))
const contractText = (c: Contract | null): string => (c === null ? 'null' : JSON.stringify([c.until, c.decides, c.accepts]))
const phasesText = (p: Phase[]): string => JSON.stringify(p.map((x) => [x.name, x.after]))

/** Three-way choice of one header field: the side that changed it wins; two different changes conflict. */
function pick<T>(o: T | undefined, a: T, b: T, text: (v: T) => string): { ok: true; value: T } | { ok: false } {
  const ta = text(a)
  const tb = text(b)
  if (ta === tb) return { ok: true, value: a }
  if (o !== undefined) {
    const to = text(o)
    if (ta === to) return { ok: true, value: b }
    if (tb === to) return { ok: true, value: a }
  }
  return { ok: false }
}

/**
 * Records in the one order a merge writes: the `a` lines as they stand, since which
 * answer came later decides; then by phase name (byte order), then seq, then `p`
 * before `v`; the end line last, where the grammar wants it.
 */
export function sortRecords(records: BlockRecord[]): BlockRecord[] {
  return [...records].sort((x, y) => {
    if (isEndLine(x) || isEndLine(y)) return (isEndLine(x) ? 1 : 0) - (isEndLine(y) ? 1 : 0)
    if (x.kind === 'a' || y.kind === 'a') return (x.kind === 'a' ? 0 : 1) - (y.kind === 'a' ? 0 : 1)
    if (x.phase !== y.phase) return x.phase < y.phase ? -1 : 1
    if (x.seq !== y.seq) return x.seq - y.seq
    return (x.kind === 'p' ? 0 : 1) - (y.kind === 'p' ? 0 : 1)
  })
}

/**
 * The answers of the side that has the most, when each other side only stopped earlier
 * in the same list; else null. The order between asks decides (a deploy yes after a
 * live no), and nothing in the lines says which of two sides answered first.
 */
function mergeAnswers(sides: Block[]): AnswerLine[] | null {
  const lists = sides.map((side) => side.records.filter((r) => r.kind === 'a'))
  const longest = lists.reduce((x, y) => (y.length > x.length ? y : x))
  return lists.every((list) => list.every((r, i) => recordText(r) === recordText(longest[i] as AnswerLine))) ? longest : null
}

/**
 * Union of two blocks over their common ancestor (null when it has no block).
 * Commutative in (a, b), idempotent and associative: the records of the result
 * are the set union of o, a and b by recordKey, written by sortRecords.
 * Conflict: one key with two different records, a header field (lane, base,
 * contract, phases) that the two sides changed differently, or answers added on both sides.
 */
export function mergeBlocks(o: Block | null, a: Block, b: Block): BlockMerge {
  const lane = pick(o?.lane, a.lane, b.lane, (v) => v)
  if (!lane.ok) return { ok: false, field: 'lane', rule: 'both sides changed it differently' }
  const base = pick(o?.base, a.base, b.base, baseText)
  if (!base.ok) return { ok: false, field: 'base', rule: 'both sides changed it differently' }
  // until and roles are one decision: never until from one side and roles from the other.
  const contract = pick(o?.contract, a.contract, b.contract, contractText)
  if (!contract.ok) return { ok: false, field: 'until', rule: 'both sides locked it differently' }
  const phases = pick(o?.phases, a.phases, b.phases, phasesText)
  if (!phases.ok) return { ok: false, field: 'phase', rule: 'both sides changed the phase list differently' }

  const seen = new Map<string, { record: BlockRecord; text: string }>()
  // Every clashing key is collected and the lexicographically first is named, so the
  // refusal is the same whichever of a and b comes first.
  let clash: { key: string; record: BlockRecord } | null = null
  for (const side of [a, b, o]) {
    if (side === null) continue
    for (const record of side.records) {
      const key = recordKey(record)
      const text = recordText(record)
      const had = seen.get(key)
      if (had === undefined) seen.set(key, { record, text })
      else if (had.text !== text && (clash === null || key < clash.key)) clash = { key, record: had.record }
    }
  }
  if (clash !== null) {
    const record = clash.record
    return { ok: false, field: recordName(record), rule: isEndLine(record) ? 'closed or abandoned differently on each side' : 'duplicate seq with different bytes' }
  }
  const answers = mergeAnswers(o === null ? [a, b] : [o, a, b])
  if (answers === null) return { ok: false, field: 'a', rule: 'both sides added answers, and their order decides' }
  const records = sortRecords([...answers, ...[...seen.values()].map((s) => s.record).filter((r) => r.kind !== 'a')])
  return { ok: true, block: { version: 1, lane: lane.value, base: base.value, contract: contract.value, phases: phases.value, records } }
}

// ── Body: git merge-file ────────────────────────────────────────────────────

export interface BodyMerge {
  /** The merged body, with conflict markers when clean is false. */
  text: string
  clean: boolean
}

/** Three-way merge of the bodies; null when `git merge-file` could not run. */
export function mergeBody(o: string, a: string, b: string): BodyMerge | null {
  if (a === b || b === o) return { text: a, clean: true }
  if (a === o) return { text: b, clean: true }
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-plan-merge-'))
  try {
    const paths = [a, o, b].map((text, i) => {
      const path = join(dir, String(i))
      writeFileSync(path, text, 'latin1')
      return path
    })
    const run = spawnSync('git', ['merge-file', '-p', '-L', 'ours', '-L', 'base', '-L', 'theirs', ...paths], {
      encoding: 'latin1',
      maxBuffer: 1 << 30,
    })
    // 0: clean; 1..127: that many conflicts; anything else is an error.
    if (run.error !== undefined || run.status === null || run.status < 0 || run.status > 127) return null
    return { text: run.stdout, clean: run.status === 0 }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ── Driver ──────────────────────────────────────────────────────────────────

export interface MergeIo {
  stderr(text: string): void
}

function refuse(io: MergeIo, r: Refusal): number {
  io.stderr(`refused: ${r.field}: ${r.rule}; next: ${r.next}\n`)
  return EXIT.REFUSED
}

/**
 * Merges %B into %A over the ancestor %O and writes the result to %A.
 * Files are read as latin1, one character per byte, so a body in any encoding
 * comes back byte for byte. Exit 0: merged. Exit 1: a block conflict (%A is
 * left as it was) or a body conflict (%A holds the merged block and a body
 * with conflict markers). Exit 3: a file or git could not be read.
 */
export function runMergeWith(io: MergeIo, O: string, A: string, B: string, P: string): number {
  const next = `resolve ${P} by hand, then git add ${P}`
  let o: string
  let a: string
  let b: string
  try {
    o = readFileSync(O, 'latin1')
    a = readFileSync(A, 'latin1')
    b = readFileSync(B, 'latin1')
  } catch (error) {
    io.stderr(`zhrn plan merge: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT.INTERNAL
  }
  const po = readPlan(o)
  const pa = readPlan(a)
  const pb = readPlan(b)
  for (const [name, parsed] of [['ancestor', po], ['ours', pa], ['theirs', pb]] as const) {
    if (!parsed.ok && parsed.reason !== 'absent') {
      return refuse(io, { field: parsed.field, rule: `${name} line ${parsed.line}: ${parsed.rule}`, next })
    }
  }

  let head = ''
  let bodies: [string, string, string]
  if (pa.ok && pb.ok) {
    const merged = mergeBlocks(po.ok ? po.plan.block : null, pa.plan.block, pb.plan.block)
    if (!merged.ok) return refuse(io, { field: merged.field, rule: merged.rule, next })
    try {
      head = serializeBlock(merged.block)
    } catch (error) {
      // The union does not fit the grammar, e.g. a line of a phase the merged phase list dropped.
      return refuse(io, { field: 'block', rule: error instanceof Error ? error.message : String(error), next })
    }
    // An ancestor without a block is the old shape or an empty file: all of it is body.
    bodies = [po.ok ? o.slice(po.plan.end) : o, a.slice(pa.plan.end), b.slice(pb.plan.end)]
  } else if (!pa.ok && !pb.ok && !po.ok) {
    bodies = [o, a, b]
  } else {
    return refuse(io, { field: 'zhrn-plan', rule: 'the block is on one side and not on the other', next })
  }

  const body = mergeBody(...bodies)
  if (body === null) {
    io.stderr('zhrn plan merge: git merge-file failed\n')
    return EXIT.INTERNAL
  }
  try {
    writeFileSync(A, head + body.text, 'latin1')
  } catch (error) {
    io.stderr(`zhrn plan merge: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT.INTERNAL
  }
  if (!body.clean) return refuse(io, { field: 'body', rule: 'both sides changed the same lines; conflict markers written', next })
  return EXIT.OK
}

/** The driver as git calls it: `zhrn plan merge %O %A %B %P`. */
export function runMerge(O: string, A: string, B: string, P: string): Promise<number> {
  return Promise.resolve(runMergeWith({ stderr: (text) => void process.stderr.write(text) }, O, A, B, P))
}
