// `zhrn check panel`: merge check-panel reviewer reports into one verdict.
// Effect Schema checks the shape of a report; what is printed is the report as it was
// written (extra keys, key order, 1.0 against 1), never the decoded value.
// Imports nothing from src/plan (R9), and only `zhrn check panel` loads Effect.

import { readFileSync } from 'node:fs'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

const PROG = 'zhrn check panel'
const MAX_REVIEWERS = 3
const LINE_GAP = 3
const SEVERITY = { critical: 3, major: 2, minor: 1 }

// ---------------------------------------------------------------- JSON that prints back as written

/**
 * JSON in which every string and key starts with "s" and every number is a string that
 * starts with "n". JSON.parse alone would round big integers, turn 1.0 into 1, move keys
 * such as "2" to the front and refuse NaN.
 */
export type Raw = null | boolean | string | Raw[] | { [key: string]: Raw }
export type Json = null | boolean | bigint | number | string | Json[] | { [key: string]: Json }

const TOKEN = /"([^"\\]*(?:\\[^][^"\\]*)*)("?)|(?:NaN|-?Infinity|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?)(?:[ \t\r\n]*(:))?/g
const TAGGED = /"([sn])([^"\\]*(?:\\[^][^"\\]*)*)"/g

/** One spelling per number: digits for an integer, a fraction or an exponent for a float. */
function numberText(source: string): string {
  if (/^-?\d+$/.test(source)) return String(BigInt(source))
  const f = Number(source)
  const abs = Math.abs(f)
  if (abs !== 0 && (abs < 1e-4 || (abs >= 1e16 && abs < Infinity))) return f.toExponential().replace(/(e[+-])(\d)$/, '$10$2')
  const text = Object.is(f, -0) ? '-0' : String(f)
  return Number.isInteger(f) ? `${text}.0` : text
}

/** Throws a SyntaxError on anything but one JSON value (NaN and Infinity are accepted). */
export function parseRaw(text: string): Raw {
  const tagged = text.replace(TOKEN, (token, body?: string, close?: string, colon?: string) => {
    if (body === undefined ? colon !== undefined : close === '') throw new SyntaxError('a string without an end, or a key that is not a string')
    return body === undefined ? `"n${numberText(token)}"` : `"s${body}"`
  })
  return JSON.parse(tagged, (key, value) => {
    if (key.startsWith('n')) throw new SyntaxError('a key must be a string')
    return value
  })
}

/** Two-space indent, ASCII only. */
export function printRaw(raw: Raw): string {
  return JSON.stringify(raw, null, 2)
    .replace(TAGGED, (_, tag: string, body: string) => (tag === 's' ? `"${body}"` : body))
    .replace(/[^\x00-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}

/** The value itself: a bigint for an integer, a number for a float. */
export function plain(raw: Raw): Json {
  if (typeof raw === 'string') {
    const body = raw.slice(1)
    return raw.startsWith('s') ? body : /^-?\d+$/.test(body) ? BigInt(body) : Number(body)
  }
  if (Array.isArray(raw)) return raw.map(plain)
  if (raw === null || typeof raw === 'boolean') return raw
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.slice(1), plain(value)]))
}

// ---------------------------------------------------------------- comparing values a report may hold

type Dict<T> = { [key: string]: T }
const isDict = <T>(v: T | undefined): v is T & Dict<T> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumber = (v: Json): v is boolean | bigint | number => ['boolean', 'bigint', 'number'].includes(typeof v)
/** Absent, null, false, zero or empty. */
const isBlank = (v: Json | undefined): boolean => (typeof v === 'object' && v !== null ? Object.keys(v).length === 0 : !v && !Number.isNaN(v))

/** Deep equality in which 1, 1.0 and true are equal. */
function same(a: Json, b: Json): boolean {
  if (isNumber(a) && isNumber(b)) return a == b
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b
  const [x, y] = [a as Dict<Json>, b as Dict<Json>]
  const keys = Object.keys(x)
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(y).length && keys.every((k) => Object.hasOwn(y, k) && same(x[k] as Json, y[k] as Json))
}

/** Numbers by value, strings by code point, lists by their first difference; anything else has no order. */
function less(a: Json, b: Json): boolean {
  if (isNumber(a) && isNumber(b)) return a < b
  if (typeof a === 'string' && typeof b === 'string') return less(Array.from(a, (c) => c.codePointAt(0)!), Array.from(b, (c) => c.codePointAt(0)!))
  if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError(`findings cannot be ordered: ${typeof a} against ${typeof b}`)
  const i = a.findIndex((v, n) => n >= b.length || !same(v, b[n] as Json))
  return i === -1 ? a.length < b.length : i < b.length && less(a[i] as Json, b[i] as Json)
}

/** `a` starts at most LINE_GAP lines after `b` ends. */
function startsNear(a: Json, b: Json): boolean {
  if (!isNumber(a) || !isNumber(b)) throw new TypeError('a finding has a line that is not a number')
  const limit = typeof b === 'number' ? b + LINE_GAP : BigInt(b) + BigInt(LINE_GAP)
  return (a as bigint) <= limit
}

// ---------------------------------------------------------------- the shape of a report

const Status = Schema.Struct({ status: Schema.String })
const Tokens = Schema.Struct({ tokens: Schema.Union([Schema.BigInt.check(Schema.isGreaterThanOrEqualToBigInt(0n)), Schema.Boolean]) })
const Finding = Schema.Struct({
  axis: Schema.Literals(['Spec', 'Standards']),
  severity: Schema.Literals(['critical', 'major', 'minor']),
  file: Schema.optionalKey(Schema.Unknown),
  req_id: Schema.optionalKey(Schema.Unknown),
}).check(Schema.makeFilter((f) => !isBlank(f.file as Json) || (f.axis === 'Spec' && !isBlank(f.req_id as Json)) || 'Expected a file, or a req_id on the Spec axis'))

/** Why `value` does not fit, on one line, or null. */
function misfit(schema: Schema.ConstraintDecoder<unknown>, value: unknown): string | null {
  const result = Schema.decodeUnknownResult(schema)(value)
  return Result.isFailure(result) ? `bad report: ${result.failure.message.replace(/\s*\n\s*/g, ' ')}` : null
}

// ---------------------------------------------------------------- the merge

export interface PanelOptions {
  base: string
  head: string
  diffHash?: string
  budget: bigint
}

const ERRNO: Record<string, string> = {
  ENOENT: 'FileNotFoundError',
  EISDIR: 'IsADirectoryError',
  ENOTDIR: 'NotADirectoryError',
  EACCES: 'PermissionError',
  EPERM: 'PermissionError',
}

/** The parsed report, or the reason it is unavailable. */
function loadReport(path: string): Dict<Raw> | string {
  let bytes: Uint8Array
  try {
    bytes = readFileSync(path)
  } catch (error) {
    return `unavailable: ${ERRNO[(error as NodeJS.ErrnoException).code ?? ''] ?? 'OSError'}`
  }
  try {
    const raw = parseRaw(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
    return isDict<Raw>(raw) ? raw : 'unavailable: not an object'
  } catch (error) {
    if (error instanceof SyntaxError) return 'unavailable: JSONDecodeError'
    if ((error as NodeJS.ErrnoException).code === 'ERR_ENCODING_INVALID_ENCODED_DATA') return 'unavailable: UnicodeDecodeError'
    throw error
  }
}

/** The report's findings; empty text or an empty object counts as none. */
function findingsOf(report: Dict<Json>): Dict<Json>[] {
  const { findings = [] } = report
  if (Array.isArray(findings)) return findings as Dict<Json>[]
  if ((typeof findings === 'string' || isDict(findings)) && isBlank(findings)) return []
  throw new TypeError('findings is not a list')
}

function checkReport(report: Dict<Json>, opts: PanelOptions, spent: bigint): string | null {
  const noStatus = misfit(Status, report)
  if (noStatus !== null) return noStatus
  if (report.status !== 'ok') return `status: ${report.status}`
  if (report.base_sha !== opts.base || report.head_sha !== opts.head) return 'sha mismatch'
  if (opts.diffHash !== undefined && report.diff_hash !== opts.diffHash) return 'diff hash mismatch'
  const noTokens = misfit(Tokens, report)
  if (noTokens !== null) return noTokens
  if (spent + BigInt(report.tokens as bigint) > opts.budget) return 'over budget'
  for (const [i, finding] of findingsOf(report).entries()) {
    if (!isDict<Json>(finding)) throw new TypeError(`finding ${i} is not an object`)
    const reason = misfit(Finding, finding)
    if (reason === null) continue
    const { axis, severity } = finding
    if ((axis === 'Spec' || axis === 'Standards') && typeof severity === 'object' && severity !== null) throw new TypeError(`finding ${i} has a severity that is not text`)
    return `${reason} in finding ${i}`
  }
  return null
}

interface Item {
  raw: Dict<Raw>
  finding: Dict<Json>
  idx: number
}

function sameFinding(a: Dict<Json>, b: Dict<Json>): boolean {
  if (a.axis !== b.axis) return false
  if (isBlank(a.file) || isBlank(b.file)) return isBlank(a.file) && isBlank(b.file) && same(a.req_id ?? null, b.req_id ?? null)
  if (!same(a.file as Json, b.file as Json)) return false
  const { line_start: a0 = 0n, line_end: a1 = a0 } = a
  const { line_start: b0 = 0n, line_end: b1 = b0 } = b
  return startsNear(a0, b1) && startsNear(b0, a1)
}

const rank = (item: Item): number => SEVERITY[item.finding.severity as keyof typeof SEVERITY]
const reviewerOf = (report: Dict<Raw>, fallback: string): Raw => (Object.hasOwn(report, 'sreviewer') ? (report.sreviewer as Raw) : `s${fallback}`)

function merge(valid: Dict<Raw>[]): Raw[] {
  const groups: { kept: Item; reviewers: Set<number> }[] = []
  valid.forEach((report, idx) => {
    findingsOf(plain(report) as Dict<Json>).forEach((finding, i) => {
      const item: Item = { raw: (report.sfindings as Dict<Raw>[])[i] as Dict<Raw>, finding, idx }
      const group = groups.find((g) => sameFinding(g.kept.finding, finding))
      if (group === undefined) {
        groups.push({ kept: item, reviewers: new Set([idx]) })
        return
      }
      group.reviewers.add(idx)
      if (rank(item) > rank(group.kept)) group.kept = item
    })
  })
  const sorted = groups.map(({ kept, reviewers }) => {
    const { file, line_start = 0n } = kept.finding
    const key: Json[] = [-rank(kept), -reviewers.size, kept.idx, isBlank(file) ? '' : (file as Json), line_start]
    const reviewer = reviewerOf(valid[kept.idx] as Dict<Raw>, String(kept.idx))
    return { key, raw: { ...kept.raw, sreviewer: reviewer, sagreed: `s${reviewers.size}/${valid.length}` } }
  })
  sorted.sort((x, y) => (less(x.key, y.key) ? -1 : less(y.key, x.key) ? 1 : 0))
  return sorted.map((s) => s.raw)
}

/** Check and merge the reports at `paths`: stdout and stderr text, rc 0. */
export function mergePanel(paths: string[], opts: PanelOptions): { stdout: string; stderr: string; rc: number } {
  const valid: Dict<Raw>[] = []
  const rejected: Raw[] = []
  let spent = 0n
  paths.forEach((path, i) => {
    const raw = i < MAX_REVIEWERS ? loadReport(path) : 'over reviewer limit'
    if (typeof raw === 'string') return void rejected.push({ sreviewer: `s${path}`, sreason: `s${raw}` })
    const report = plain(raw) as Dict<Json>
    const reason = checkReport(report, opts, spent)
    if (reason !== null) return void rejected.push({ sreviewer: reviewerOf(raw, path), sreason: `s${reason}` })
    spent += BigInt(report.tokens as bigint)
    valid.push(raw)
  })
  const verdict = valid.length >= 2 ? 'ok' : `degraded (${valid.length}/${Math.min(paths.length, MAX_REVIEWERS)})`
  const doc = { spanel: `s${verdict}`, svalid: valid.map((r) => reviewerOf(r, '')), srejected: rejected, stokens: `n${spent}`, sfindings: merge(valid) }
  return { stdout: `${printRaw(doc)}\n`, stderr: `panel: ${verdict}\n`, rc: 0 }
}

// ---------------------------------------------------------------- argparse

const USAGE = `usage: ${PROG} [-h] --base BASE --head HEAD [--diff-hash DIFF_HASH]
                        --budget BUDGET
                        reports [reports ...]
`

export const PANEL_HELP = `${USAGE}
Merge multi-model panel reports per check-review.md § Multi-model panel.

positional arguments:
  reports

options:
  -h, --help            show this help message and exit
  --base BASE
  --head HEAD
  --diff-hash DIFF_HASH
  --budget BUDGET
`

const OPTIONS = ['--help', '--base', '--head', '--diff-hash', '--budget']
const DEST: Record<string, 'base' | 'head' | 'diffHash' | 'budget'> = { '--base': 'base', '--head': 'head', '--diff-hash': 'diffHash', '--budget': 'budget' }

class UsageError extends Error {}

type Parsed = { help: true } | { help: false; opts: PanelOptions; reports: string[] }

/** The subset of argparse the script's parser exercises; errors follow argparse's message text, without Python's quoting. */
export function parseArgs(argv: string[]): Parsed {
  const dd = argv.indexOf('--')
  // Classify every token first, as argparse does; an ambiguous abbreviation is an
  // option-like token whose error is raised only when the walk reaches it (Python 3.15).
  const kinds = argv.map((arg, i): { kind: 'O' | 'A' | '-'; opt?: string; explicit?: string; ambiguous?: string } => {
    if (dd !== -1 && i > dd) return { kind: 'A' }
    if (i === dd) return { kind: '-' }
    if (!arg.startsWith('-') || arg === '-') return { kind: 'A' }
    if (arg === '-h' || OPTIONS.includes(arg)) return { kind: 'O', opt: arg === '-h' ? '--help' : arg }
    const eq = arg.indexOf('=')
    if (eq !== -1 && (arg.slice(0, eq) === '-h' || OPTIONS.includes(arg.slice(0, eq)))) {
      const o = arg.slice(0, eq)
      return { kind: 'O', opt: o === '-h' ? '--help' : o, explicit: arg.slice(eq + 1) }
    }
    if (arg.startsWith('--')) {
      const prefix = eq === -1 ? arg : arg.slice(0, eq)
      const matches = OPTIONS.filter((o) => o.startsWith(prefix))
      if (matches.length > 1) return { kind: 'O', ambiguous: `ambiguous option: ${arg} could match ${matches.join(', ')}` }
      if (matches.length === 1) return { kind: 'O', opt: matches[0] as string, ...(eq === -1 ? {} : { explicit: arg.slice(eq + 1) }) }
    } else if (arg.startsWith('-h')) return { kind: 'O', opt: '--help' } // -hX: -h acts before X is read
    if (/^-\d+$|^-\d*\.\d+$/.test(arg) || arg.includes(' ')) return { kind: 'A' }
    return { kind: 'O' }
  })
  const got: Partial<Record<'base' | 'head' | 'diffHash', string>> & { budget?: bigint } = {}
  let reports: string[] | undefined
  const extras: string[] = []
  for (let i = 0; i < argv.length; ) {
    const k = kinds[i] as (typeof kinds)[number]
    const arg = argv[i] as string
    if (k.kind === 'O') {
      i++
      if (k.ambiguous !== undefined) throw new UsageError(k.ambiguous)
      if (k.opt === undefined) {
        extras.push(arg)
        continue
      }
      if (k.opt === '--help') {
        if (k.explicit !== undefined) throw new UsageError(`argument -h/--help: ignored explicit argument '${k.explicit}'`)
        return { help: true }
      }
      let value = k.explicit
      if (value === undefined) {
        if (i >= argv.length || (kinds[i] as (typeof kinds)[number]).kind !== 'A') throw new UsageError(`argument ${k.opt}: expected one argument`)
        value = argv[i++] as string
      }
      const dest = DEST[k.opt] as 'base' | 'head' | 'diffHash' | 'budget'
      if (dest === 'budget') {
        if (!/^\s*[+-]?\d+(?:_\d+)*\s*$/.test(value)) throw new UsageError(`argument --budget: invalid int value: '${value}'`)
        got.budget = BigInt(value.trim().replaceAll('_', ''))
      } else got[dest] = value
      continue
    }
    // A run of positionals; the first run fills `reports`, later runs are unrecognized.
    const run: string[] = []
    while (i < argv.length && (kinds[i] as (typeof kinds)[number]).kind !== 'O') {
      if ((kinds[i] as (typeof kinds)[number]).kind === 'A') run.push(argv[i] as string)
      i++
    }
    if (run.length === 0) continue
    if (reports === undefined) reports = run
    else extras.push(...run)
  }
  const missing = [
    got.base === undefined && '--base',
    got.head === undefined && '--head',
    got.budget === undefined && '--budget',
    reports === undefined && 'reports',
  ].filter((x): x is string => x !== false)
  if (missing.length > 0) throw new UsageError(`the following arguments are required: ${missing.join(', ')}`)
  if (extras.length > 0) throw new UsageError(`unrecognized arguments: ${extras.join(' ')}`)
  const opts: PanelOptions = { base: got.base as string, head: got.head as string, budget: got.budget as bigint }
  if (got.diffHash !== undefined) opts.diffHash = got.diffHash
  return { help: false, opts, reports: reports as string[] }
}

/** The whole command as text: parse argv, merge, and report. */
export function panel(argv: string[]): { stdout: string; stderr: string; rc: number } {
  let parsed: Parsed
  try {
    parsed = parseArgs(argv)
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    return { stdout: '', stderr: `${USAGE}${PROG}: error: ${error.message}\n`, rc: 2 }
  }
  if (parsed.help) return { stdout: PANEL_HELP, stderr: '', rc: 0 }
  return mergePanel(parsed.reports, parsed.opts)
}

/** `zhrn check panel <argv>`; resolves the exit code. A value nothing can iterate or order throws (exit 3). */
export async function runPanel(argv: string[]): Promise<number> {
  const { stdout, stderr, rc } = panel(argv)
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  return rc
}