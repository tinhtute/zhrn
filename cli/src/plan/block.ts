// The plan state block: parse and serialise (plan zhrn-plan-state, R5).
//
// A plan file opens with one frontmatter block. It is the only machine state;
// nothing here reads the body, and the parser stops at the closing delimiter.
//
// Grammar. One record per line, LF only, printable ASCII (tab only where shown
// as <TAB>), fields separated by exactly one space, no trailing whitespace, no
// blank or unknown line. One block has one spelling, so parse → serialise gives
// back the same bytes and the guard may compare lines byte for byte.
//
//   ---
//   zhrn-plan: 1                                   marker; always line 2
//   lane: tiny|normal|high-risk
//   base: <sha> rc=<0-255>                         optional; written by `new` or `base`
//   until: verified|pr|merged|live                 optional: the run contract, always with roles
//   roles: <decides> <accepts>                     directly after until; role names, neither is "agent"
//   phase: <name>                                  in plan order; none in a draft or before the phases are planned
//   after: <name> <p1>,<p2>                        optional; directly after its phase line (Q17)
//   p: <phase> <seq> <classes><TAB><cmd>[<TAB><cmd>...]
//   v: <phase> <seq> <verdict> <mode> <judge> <judge-model> <judged-sha> <proof-hash>
//   a: <ask> <seq> <yes|no> <role> <sha> <contract-hash>   only in a block with a contract
//   close: <sha>                                   the plan is done
//   abandon: <sha><TAB><reason>                    the plan is dropped, phases as they are
//   ---
//
// Sections come in that order: marker, lane, base, until and roles, every phase (each
// with its after line), then the records p, v and a in any order, then at most one end
// line, close or abandon, always the last record. Without a phase only a and abandon may follow. A verb appends its one line directly
// above the closing delimiter; the merge driver may emit the records sorted by
// (phase, seq) instead. Both orders parse, and `records`
// keeps file order. Order of effect comes from seq, never from line position.
//
//   <name>         [a-z0-9][a-z0-9-]*, unique among phase lines
//                  with a contract, no phase is named after an <ask>: the commit trailer names either
//   <seq>          1 or more, no leading zero; unique per (p|v, phase) and per (a, ask)
//   <ask>          goal|deploy|accept|deploying|live
//   <contract-hash>   contractHash() of model.ts when the answer was given
//   <classes>      output|unit|integration|property|model|proof joined by ",", in that order, each once
//   <cmd>          a proof command: printable ASCII, no tab, no leading or trailing space
//   <reason>       why the plan is dropped: spelled like a <cmd>, never empty
//   <verdict>      APPROVED|APPROVE_WITH_REQUESTS|REQUEST_CHANGES|BLOCKED|UNBLOCKED
//   <mode>         gate|full|bounded
//   <judge>        independent|same-session
//   <judge-model>  [A-Za-z0-9][A-Za-z0-9._-]*
//   <sha>, <judged-sha>   40 or 64 lowercase hex characters: a full SHA-1 or SHA-256 id
//   <proof-hash>   proofSetHash() of the phase's proof set that was judged
//
// A BLOCKED or UNBLOCKED line (`block`, `unblock`) writes "-" for the last five
// fields; a gate verdict writes none of them as "-". after, p and v name
// declared phases only.
//
// proofSetHash: the first 12 hex characters of SHA-256 over the p line's bytes
// after "<seq> ": <classes><TAB><cmd>[<TAB><cmd>...], no line break.
//
// With SHA-1, a v line is about 100 bytes with its line break: 109 for
//   v: build 2 APPROVED full independent claude-fable-5-2 <40 hex> <12 hex>
// and 123 for the longest verdict, APPROVE_WITH_REQUESTS, on a phase named measure.
// A SHA-256 id adds 24 bytes.

import { createHash } from 'node:crypto'
import {
  ASKS,
  FULL_SHA,
  JUDGES,
  LANES,
  MODES,
  PROOF_CLASSES,
  UNTIL,
  VERDICTS,
  type Base,
  type Block,
  type BlockError,
  type BlockRecord,
  type Contract,
  type EndLine,
  type Lane,
  type ParseResult,
  type Phase,
  type ProofClass,
  type ProofSet,
  type Until,
  type VLine,
} from './types'

export const DELIMITER = '---'
export const MARKER = 'zhrn-plan: 1'
const OPENING = `${DELIMITER}\n${MARKER}\n`

const NAME = /^[a-z0-9][a-z0-9-]*$/
const SEQ = /^[1-9][0-9]{0,8}$/
const RC = /^(0|[1-9][0-9]{0,2})$/
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const HASH = /^[0-9a-f]{12}$/
const PRINTABLE = /^[\x20-\x7e]*$/
const PRINTABLE_OR_TAB = /^[\x20-\x7e\t]*$/

/** Why a line is not a record: the field at fault and the rule it breaks. */
export interface LineFault {
  ok: false
  field: string
  rule: string
}
export type RecordResult = { ok: true; record: BlockRecord } | LineFault

export class BlockFormatError extends Error {
  constructor(
    readonly field: string,
    readonly rule: string,
  ) {
    super(`${field}: ${rule}`)
    this.name = 'BlockFormatError'
  }
}

function fault(field: string, rule: string): LineFault {
  return { ok: false, field, rule }
}

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

/** The hash a `v` line carries for the proof set it judged. */
export function proofSetHash(set: Pick<ProofSet, 'classes' | 'proofs'>): string {
  return createHash('sha256').update(proofPayload(set)).digest('hex').slice(0, 12)
}

function proofPayload(set: Pick<ProofSet, 'classes' | 'proofs'>): string {
  return `${set.classes.join(',')}\t${set.proofs.join('\t')}`
}

function parseProofSet(rest: string): RecordResult {
  const tab = rest.indexOf('\t')
  if (tab === -1) return fault('p', 'needs <phase> <seq> <classes><TAB><cmd>')
  const head = rest.slice(0, tab).split(' ')
  const [phase, seq, classList] = head
  if (head.length !== 3 || phase === undefined || seq === undefined || classList === undefined) {
    return fault('p', 'needs <phase> <seq> <classes> before the first tab')
  }
  if (!NAME.test(phase)) return fault('p.phase', 'must match [a-z0-9][a-z0-9-]*')
  if (!SEQ.test(seq)) return fault('p.seq', 'must be a positive integer without a leading zero')
  const classes = classList.split(',')
  if (!classes.every((value): value is ProofClass => isOneOf(PROOF_CLASSES, value))) {
    return fault('p.classes', `must be drawn from ${PROOF_CLASSES.join(',')}`)
  }
  if (PROOF_CLASSES.filter((value) => classes.includes(value)).join(',') !== classList) {
    return fault('p.classes', `must list each class once, in the order ${PROOF_CLASSES.join(',')}`)
  }
  const proofs = rest.slice(tab + 1).split('\t')
  for (const proof of proofs) {
    if (proof === '') return fault('p.proofs', 'a proof command must not be empty')
    if (proof !== proof.trim()) return fault('p.proofs', 'a proof command must not start or end with a space')
    if (!PRINTABLE.test(proof)) return fault('p.proofs', 'a proof command must be printable ASCII without a tab or line break')
  }
  return { ok: true, record: { kind: 'p', phase, seq: Number(seq), classes, proofs } }
}

function parseVLine(rest: string): RecordResult {
  if (rest.includes('\t')) return fault('v', 'must not contain a tab')
  const fields = rest.split(' ')
  const [phase, seq, verdict, mode, judge, judgeModel, judgedSha, proofHash] = fields
  if (
    fields.length !== 8 ||
    phase === undefined ||
    seq === undefined ||
    verdict === undefined ||
    mode === undefined ||
    judge === undefined ||
    judgeModel === undefined ||
    judgedSha === undefined ||
    proofHash === undefined
  ) {
    return fault('v', 'needs <phase> <seq> <verdict> <mode> <judge> <judge-model> <judged-sha> <proof-hash>')
  }
  if (!NAME.test(phase)) return fault('v.phase', 'must match [a-z0-9][a-z0-9-]*')
  if (!SEQ.test(seq)) return fault('v.seq', 'must be a positive integer without a leading zero')
  if (!isOneOf(VERDICTS, verdict)) return fault('v.verdict', `must be one of ${VERDICTS.join('|')}`)
  const base = { kind: 'v' as const, phase, seq: Number(seq), verdict }
  if (verdict === 'BLOCKED' || verdict === 'UNBLOCKED') {
    if (mode !== '-' || judge !== '-' || judgeModel !== '-' || judgedSha !== '-' || proofHash !== '-') {
      return fault('v', `a ${verdict} line writes "-" for mode, judge, judge-model, judged-sha and proof-hash`)
    }
    return { ok: true, record: { ...base, mode: null, judge: null, judgeModel: null, judgedSha: null, proofHash: null } }
  }
  if (!isOneOf(MODES, mode)) return fault('v.mode', `must be one of ${MODES.join('|')}`)
  if (!isOneOf(JUDGES, judge)) return fault('v.judge', `must be one of ${JUDGES.join('|')}`)
  if (!MODEL.test(judgeModel)) return fault('v.judge-model', 'must match [A-Za-z0-9][A-Za-z0-9._-]*')
  if (!FULL_SHA.test(judgedSha)) return fault('v.judged-sha', 'must be 40 or 64 lowercase hex characters')
  if (!HASH.test(proofHash)) return fault('v.proof-hash', 'must be 12 lowercase hex characters')
  return { ok: true, record: { ...base, mode, judge, judgeModel, judgedSha, proofHash } }
}

function parseAnswer(rest: string): RecordResult {
  const [ask = '', seq = '', answer = '', by = '', sha = '', contractHash = '', ...more] = rest.split(' ')
  if (contractHash === '' || more.length > 0 || rest.includes('\t')) return fault('a', 'needs <ask> <seq> <yes|no> <role> <sha> <contract-hash>')
  if (!isOneOf(ASKS, ask)) return fault('a.ask', `must be one of ${ASKS.join('|')}`)
  if (!SEQ.test(seq)) return fault('a.seq', 'must be a positive integer without a leading zero')
  if (answer !== 'yes' && answer !== 'no') return fault('a.answer', 'must be yes or no')
  if (!NAME.test(by)) return fault('a.role', 'must match [a-z0-9][a-z0-9-]*')
  if (!FULL_SHA.test(sha)) return fault('a.sha', 'must be 40 or 64 lowercase hex characters')
  if (!HASH.test(contractHash)) return fault('a.contract-hash', 'must be 12 lowercase hex characters')
  return { ok: true, record: { kind: 'a', ask, seq: Number(seq), answer, by, sha, contractHash } }
}

/** Parses one `p`, `v`, `a`, `close` or `abandon` line, given without its line break. */
export function parseRecord(line: string): RecordResult {
  if (line.includes('\n') || line.includes('\r')) return fault('line', 'must not contain a line break')
  if (!PRINTABLE_OR_TAB.test(line)) return fault('line', 'must be printable ASCII')
  if (line.startsWith('p: ')) return parseProofSet(line.slice(3))
  if (line.startsWith('v: ')) return parseVLine(line.slice(3))
  if (line.startsWith('a: ')) return parseAnswer(line.slice(3))
  if (line.startsWith('close: ')) {
    const sha = line.slice(7)
    if (!FULL_SHA.test(sha)) return fault('close', 'must be 40 or 64 lowercase hex characters')
    return { ok: true, record: { kind: 'close', sha } }
  }
  if (line.startsWith('abandon: ')) {
    const tab = line.indexOf('\t')
    if (tab === -1 || !FULL_SHA.test(line.slice(9, tab))) return fault('abandon', 'needs <sha><TAB><reason>, the sha 40 or 64 lowercase hex characters')
    const reason = line.slice(tab + 1)
    if (reason === '' || reason !== reason.trim() || !PRINTABLE.test(reason)) {
      return fault('abandon.reason', 'must be printable ASCII without a tab, not empty, no leading or trailing space')
    }
    return { ok: true, record: { kind: 'abandon', sha: line.slice(9, tab), reason } }
  }
  return fault('line', 'must be a p, v, a, close or abandon line')
}

/** What a line before the end line counts its seq in: the phase of a `p` or `v` line, the ask of an `a` line. */
export function recordTopic(record: Exclude<BlockRecord, EndLine>): string {
  return record.kind === 'a' ? record.ask : record.phase
}

/** True for the line that ends a plan: close or abandon. */
export function isEndLine(record: BlockRecord): record is EndLine {
  return record.kind === 'close' || record.kind === 'abandon'
}

function recordLine(record: BlockRecord): string {
  if (record.kind === 'close') return `close: ${record.sha}`
  if (record.kind === 'abandon') return `abandon: ${record.sha}\t${record.reason}`
  if (record.kind === 'p') return `p: ${record.phase} ${record.seq} ${proofPayload(record)}`
  if (record.kind === 'a') return `a: ${record.ask} ${record.seq} ${record.answer} ${record.by} ${record.sha} ${record.contractHash}`
  const dash = (value: string | null): string => value ?? '-'
  return [
    'v:',
    record.phase,
    String(record.seq),
    record.verdict,
    dash(record.mode),
    dash(record.judge),
    dash(record.judgeModel),
    dash(record.judgedSha),
    dash(record.proofHash),
  ].join(' ')
}

/** One record as its line, without the line break. Throws BlockFormatError on a value the grammar cannot hold. */
export function serializeRecord(record: BlockRecord): string {
  const line = recordLine(record)
  const parsed = parseRecord(line)
  if (!parsed.ok) throw new BlockFormatError(parsed.field, parsed.rule)
  // A tab inside a command would read back as two commands.
  if (record.kind === 'p' && parsed.record.kind === 'p' && parsed.record.proofs.length !== record.proofs.length) {
    throw new BlockFormatError('p.proofs', 'a proof command must be printable ASCII without a tab or line break')
  }
  return line
}

/**
 * Parses the block that opens `text`. Reads up to the closing delimiter line
 * and no further; whatever follows `end` is the body and is never inspected.
 */
export function parseBlock(text: string): ParseResult {
  if (!text.startsWith(OPENING)) {
    // A marker behind a BOM, blank lines or CRLF is a block, not an old-shape plan:
    // never read it as absent, or migrate and new would add a second block.
    const lead = /^(\xEF\xBB\xBF|\u{FEFF})?((?:\r?\n)*)/u.exec(text) as RegExpExecArray
    if (/^---\r?\nzhrn-plan: 1\r?\n/.test(text.slice(lead[0].length, lead[0].length + 20))) {
      if (lead[1] !== undefined) return { ok: false, reason: 'malformed', line: 1, field: 'line', rule: 'must not start with a byte-order mark' }
      if (lead[2] !== '') return { ok: false, reason: 'malformed', line: 1, field: 'line', rule: 'the block must open the file on line 1' }
      return { ok: false, reason: 'malformed', line: text.startsWith('---\r') ? 1 : 2, field: 'line', rule: 'must use LF line endings' }
    }
    const lines = text.slice(lead[0].length).split('\n')
    const isDelimiter = (at: number): boolean => lines[at] === DELIMITER || lines[at] === `${DELIMITER}\r`
    for (let at = 1; isDelimiter(0) && at < lines.length && !isDelimiter(at); at += 1) {
      if (!(lines[at] as string).startsWith('zhrn-plan:') || (at === 1 && lines[at] === MARKER)) continue
      const above = lead[0].split('\n').length - 1
      return { ok: false, reason: 'unsupported', line: above + at + 1, field: 'zhrn-plan', rule: `this zstack-cli reads only ${MARKER} on line 2, install a newer zstack-cli` }
    }
    const line = text.startsWith(`${DELIMITER}\n`) ? 2 : 1
    return { ok: false, reason: 'absent', line, field: 'block', rule: `the plan must open with ${DELIMITER} and ${MARKER}` }
  }
  let pos = OPENING.length
  let lineNo = 2
  const bad = (field: string, rule: string): BlockError => ({ ok: false, reason: 'malformed', line: lineNo, field, rule })

  let lane: Lane | null = null
  let base: Base | null = null
  let until: Until | null = null
  let contract: Contract | null = null
  const phases: Phase[] = []
  const names = new Set<string>()
  const afterLines: { line: number; phase: Phase }[] = []
  const records: BlockRecord[] = []
  const seen = new Set<string>()
  let lastWasPhase = false
  let ended: EndLine['kind'] | null = null

  for (;;) {
    const eol = text.indexOf('\n', pos)
    lineNo += 1
    if (eol === -1) return bad('block', `missing the closing ${DELIMITER} line`)
    const line = text.slice(pos, eol)
    pos = eol + 1
    if (line === DELIMITER) break
    if (!PRINTABLE_OR_TAB.test(line)) return bad('line', 'must be printable ASCII, with LF line endings')
    const wasPhase = lastWasPhase
    lastWasPhase = false

    if (lane === null) {
      const value = line.startsWith('lane: ') ? line.slice(6) : ''
      if (!isOneOf(LANES, value)) return bad('lane', `line 3 must be lane: ${LANES.join('|')}`)
      lane = value
      continue
    }
    if (until !== null && contract === null) {
      const [key, decides = '', accepts = '', ...more] = line.split(' ')
      if (key !== 'roles:' || more.length > 0 || ![decides, accepts].every((role) => NAME.test(role) && role !== 'agent')) {
        return bad('roles', 'must be roles: <decides> <accepts> directly below until, neither of them agent')
      }
      contract = { until, decides, accepts }
      continue
    }
    if (line.startsWith('until: ')) {
      const value = line.slice(7)
      if (contract !== null || phases.length > 0 || records.length > 0) return bad('until', 'at most one until line, above every phase and record')
      if (!isOneOf(UNTIL, value)) return bad('until', `must be one of ${UNTIL.join('|')}`)
      until = value
      continue
    }
    if (line.startsWith('base: ')) {
      if (base !== null || contract !== null || phases.length > 0 || records.length > 0) return bad('base', 'at most one base line, directly after lane')
      const fields = line.slice(6).split(' ')
      const [sha, rc] = fields
      if (fields.length !== 2 || sha === undefined || rc === undefined || !FULL_SHA.test(sha) || !rc.startsWith('rc=') || !RC.test(rc.slice(3)) || Number(rc.slice(3)) > 255) {
        return bad('base', 'must be base: <sha> rc=<0-255>')
      }
      base = { sha, rc: Number(rc.slice(3)) }
      continue
    }
    if (line.startsWith('phase: ')) {
      if (records.length > 0) return bad('phase', 'phase lines come before every p, v, close and abandon line')
      const name = line.slice(7)
      if (!NAME.test(name)) return bad('phase', 'must match [a-z0-9][a-z0-9-]*')
      if (names.has(name)) return bad('phase', `${name} is declared twice`)
      if (contract !== null && isOneOf(ASKS, name)) return bad('phase', `${name} is an answer of the contract, name the phase otherwise`)
      names.add(name)
      phases.push({ name, after: [] })
      lastWasPhase = true
      continue
    }
    if (line.startsWith('after: ')) {
      const phase = phases[phases.length - 1]
      const fields = line.slice(7).split(' ')
      const [name, list] = fields
      if (!wasPhase || phase === undefined || fields.length !== 2 || name !== phase.name || list === undefined) {
        return bad('after', 'must be after: <phase> <p1>,<p2> directly below that phase line')
      }
      const after = list.split(',')
      if (!after.every((value) => NAME.test(value))) return bad('after', 'must list phase names joined by ","')
      if (new Set(after).size !== after.length || after.includes(name)) {
        return bad('after', 'must not repeat a phase or name its own')
      }
      phase.after = after
      afterLines.push({ line: lineNo, phase })
      continue
    }
    if (phases.length === 0 && !/^(a|abandon): /.test(line)) return bad('phase', 'at least one phase line must follow lane and base')
    if (ended !== null) return bad(ended, 'must be the last record')
    const parsed = parseRecord(line)
    if (!parsed.ok) return bad(parsed.field, parsed.rule)
    const record = parsed.record
    if (isEndLine(record)) {
      ended = record.kind
    } else {
      if (record.kind === 'a') {
        if (contract === null) return bad('a', 'an answer needs the until and roles lines')
      } else if (!names.has(record.phase)) return bad(`${record.kind}.phase`, `${record.phase} is not a declared phase`)
      const topic = recordTopic(record)
      const key = `${record.kind} ${topic} ${record.seq}`
      if (seen.has(key)) return bad(`${record.kind}.seq`, `${topic} ${record.seq} appears twice`)
      seen.add(key)
    }
    records.push(record)
  }

  if (lane === null) return bad('lane', `line 3 must be lane: ${LANES.join('|')}`)
  if (until !== null && contract === null) return bad('roles', 'a roles line must follow until')
  for (const entry of afterLines) {
    const unknown = entry.phase.after.find((name) => !names.has(name))
    if (unknown !== undefined) {
      return { ok: false, reason: 'malformed', line: entry.line, field: 'after', rule: `${unknown} is not a declared phase` }
    }
  }
  if (afterLines.length > 0) {
    const cycle = afterCycle(phases)
    if (cycle !== null) {
      const at = afterLines.find((entry) => entry.phase.name === cycle) ?? (afterLines[0] as { line: number })
      return { ok: false, reason: 'malformed', line: at.line, field: 'after', rule: `after: lines form a cycle through ${cycle}` }
    }
  }
  return { ok: true, block: { version: 1, lane, base, contract, phases, records }, end: pos }
}

/** A phase on an after: cycle, or null when the after: graph is acyclic. */
export function afterCycle(phases: readonly Phase[]): string | null {
  const after = new Map(phases.map((phase) => [phase.name, phase.after]))
  const state = new Map<string, 'open' | 'done'>()
  const visit = (name: string): string | null => {
    const seen = state.get(name)
    if (seen === 'done') return null
    if (seen === 'open') return name
    state.set(name, 'open')
    for (const dep of after.get(name) ?? []) {
      const cycle = visit(dep)
      if (cycle !== null) return cycle
    }
    state.set(name, 'done')
    return null
  }
  for (const phase of phases) {
    const cycle = visit(phase.name)
    if (cycle !== null) return cycle
  }
  return null
}

/** A phase name the grammar can hold. */
export function isPhaseName(name: string): boolean {
  return NAME.test(name)
}

/**
 * The block as bytes, from the opening delimiter through the closing one and its
 * line break. Throws BlockFormatError when the block breaks the grammar.
 */
export function serializeBlock(block: Block): string {
  const lines: string[] = [DELIMITER, MARKER, `lane: ${block.lane}`]
  if (block.base !== null) lines.push(`base: ${block.base.sha} rc=${block.base.rc}`)
  if (block.contract !== null) lines.push(`until: ${block.contract.until}`, `roles: ${block.contract.decides} ${block.contract.accepts}`)
  for (const phase of block.phases) {
    lines.push(`phase: ${phase.name}`)
    if (phase.after.length > 0) lines.push(`after: ${phase.name} ${phase.after.join(',')}`)
  }
  for (const record of block.records) lines.push(serializeRecord(record))
  lines.push(DELIMITER, '')
  const text = lines.join('\n')
  const parsed = parseBlock(text)
  if (!parsed.ok) throw new BlockFormatError(parsed.field, `line ${parsed.line}: ${parsed.rule}`)
  // The text must read back as the block it was built from, not merely parse.
  const same =
    parsed.end === text.length &&
    parsed.block.records.length === block.records.length &&
    parsed.block.phases.length === block.phases.length &&
    parsed.block.phases.every((phase, index) => {
      const given = block.phases[index]
      return given !== undefined && phase.name === given.name && phase.after.length === given.after.length
    })
  if (!same) throw new BlockFormatError('block', 'a value contains a separator or a line break')
  return text
}

/**
 * The plan text with one record appended directly above the closing delimiter:
 * the single write of gate, amend, close, abandon, block and unblock. `end` is the
 * offset parseBlock returned for `text`; the body is carried over untouched.
 */
export function appendRecord(text: string, end: number, record: BlockRecord): string {
  const closing = `${DELIMITER}\n`
  const cut = end - closing.length
  if (cut < OPENING.length || text.slice(cut, end) !== closing) {
    throw new BlockFormatError('block', 'end is not the offset just past the closing delimiter')
  }
  return `${text.slice(0, cut)}${serializeRecord(record)}\n${closing}${text.slice(end)}`
}

/**
 * Byte offset just past the block's closing delimiter line, or -1 when the
 * bytes do not open with a block. Lets a reader decode the block and skip the body.
 */
export function blockEnd(bytes: Uint8Array): number {
  for (let index = 0; index < OPENING.length; index += 1) {
    if (bytes[index] !== OPENING.charCodeAt(index)) return -1
  }
  // Each line starts at `start`; the closing delimiter is a line that is exactly "---".
  let start = OPENING.length
  while (start < bytes.length) {
    const eol = bytes.indexOf(10, start)
    if (eol === -1) return -1
    if (eol - start === 3 && bytes[start] === 45 && bytes[start + 1] === 45 && bytes[start + 2] === 45) return eol + 1
    start = eol + 1
  }
  return -1
}

/** The phase's proof set with the highest seq, or null when it has none. */
export function currentProofSet(block: Block, phase: string): ProofSet | null {
  let current: ProofSet | null = null
  for (const record of block.records) {
    if (record.kind === 'p' && record.phase === phase && (current === null || record.seq > current.seq)) current = record
  }
  return current
}

/** The phase's `v` line with the highest seq, or null when it has none. */
export function lastVLine(block: Block, phase: string): VLine | null {
  let last: VLine | null = null
  for (const record of block.records) {
    if (record.kind === 'v' && record.phase === phase && (last === null || record.seq > last.seq)) last = record
  }
  return last
}

/** The seq the next `p` or `v` line of the phase takes. */
export function nextSeq(block: Block, kind: 'p' | 'v', phase: string): number {
  let highest = 0
  for (const record of block.records) {
    if (record.kind === kind && record.phase === phase && record.seq > highest) highest = record.seq
  }
  return highest + 1
}

/** The line that ended the plan, or null while it is open. */
export function endLine(block: Block): EndLine | null {
  const last = block.records[block.records.length - 1]
  return last !== undefined && isEndLine(last) ? last : null
}
