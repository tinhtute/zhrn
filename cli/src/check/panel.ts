// `zhrn check panel`: a port of skills/stages/check/scripts/panel-merge.py.
// Same verdict, same stdout and stderr bytes (golden parity:
// cli/tests/fixtures/check/panel-merge-cases). The script's Python semantics are
// reproduced on purpose: reports parse into Python-shaped values (int vs float,
// dict key order, duplicate keys), output is `json.dump(..., indent=2)` with
// ensure_ascii, and equality, truthiness and ordering follow Python rules.
// Imports nothing from src/plan (R9).

import { readFileSync } from 'node:fs'

const PROG = 'zhrn check panel'
const MAX_REVIEWERS = 3
const LINE_GAP = 3n
const SEVERITY: Record<string, bigint> = { critical: 3n, major: 2n, minor: 1n }
const AXES = ['Spec', 'Standards']

// ---------------------------------------------------------------- Python values

/** A Python float; a bare bigint is a Python int. */
export class PyFloat {
  constructor(readonly v: number) {}
}
export type PyVal = null | boolean | bigint | PyFloat | string | PyVal[] | PyDict
export type PyDict = Map<string, PyVal>

/** An exception the Python script would raise uncaught (it would exit 1 with a traceback). */
export class PyCrash extends Error {}

const isDict = (v: PyVal): v is PyDict => v instanceof Map
const isNum = (v: PyVal): v is boolean | bigint | PyFloat => typeof v === 'boolean' || typeof v === 'bigint' || v instanceof PyFloat

function typeName(v: PyVal): string {
  if (v === null) return 'NoneType'
  if (typeof v === 'boolean') return 'bool'
  if (typeof v === 'bigint') return 'int'
  if (v instanceof PyFloat) return 'float'
  if (typeof v === 'string') return 'str'
  if (Array.isArray(v)) return 'list'
  return 'dict'
}

const get = (d: PyDict, key: string, dflt: PyVal = null): PyVal => (d.has(key) ? (d.get(key) as PyVal) : dflt)

function truthy(v: PyVal): boolean {
  if (v === null) return false
  if (typeof v === 'boolean') return v
  if (typeof v === 'bigint') return v !== 0n
  if (v instanceof PyFloat) return v.v !== 0
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0
  return v.size > 0
}

/** Compare two Python numbers exactly; NaN yields null (every comparison false). */
function numCmp(a: boolean | bigint | PyFloat, b: boolean | bigint | PyFloat): -1 | 0 | 1 | null {
  const n = (x: boolean | bigint | PyFloat): bigint | number => (typeof x === 'boolean' ? (x ? 1n : 0n) : x instanceof PyFloat ? x.v : x)
  const x = n(a)
  const y = n(b)
  if (typeof x === 'bigint' && typeof y === 'bigint') return x < y ? -1 : x > y ? 1 : 0
  if (typeof x === 'number' && typeof y === 'number') {
    if (Number.isNaN(x) || Number.isNaN(y)) return null
    return x < y ? -1 : x > y ? 1 : 0
  }
  const flip = typeof x === 'number'
  const i = (flip ? y : x) as bigint
  const f = (flip ? x : y) as number
  let c: -1 | 0 | 1
  if (Number.isNaN(f)) return null
  if (!Number.isFinite(f)) c = f > 0 ? -1 : 1
  else {
    const fl = Math.floor(f)
    const bf = BigInt(fl)
    c = i < bf ? -1 : i > bf ? 1 : f === fl ? 0 : -1
  }
  return flip ? ((-c) as -1 | 0 | 1) : c
}

/** Python `==`. */
function pyEq(a: PyVal, b: PyVal): boolean {
  if (isNum(a) && isNum(b)) return numCmp(a, b) === 0
  if (a === null || b === null) return a === b
  if (typeof a === 'string' || typeof b === 'string') return a === b
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i] as PyVal))
  if (isDict(a) && isDict(b)) {
    if (a.size !== b.size) return false
    for (const [k, v] of a) if (!b.has(k) || !pyEq(v, b.get(k) as PyVal)) return false
    return true
  }
  return false
}

/** Compare strings by code point, as Python does (JS `<` compares UTF-16 units). */
function strCmp(a: string, b: string): number {
  const x = Array.from(a)
  const y = Array.from(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = (x[i] as string).codePointAt(0)! - (y[i] as string).codePointAt(0)!
    if (d !== 0) return d
  }
  return x.length - y.length
}

/** Python `a < b`, raising the TypeError Python raises for unorderable types. */
function pyLt(a: PyVal, b: PyVal, op = '<'): boolean {
  if (isNum(a) && isNum(b)) return numCmp(a, b) === -1
  if (typeof a === 'string' && typeof b === 'string') return strCmp(a, b) < 0
  if (Array.isArray(a) && Array.isArray(b)) return seqLt(a, b)
  throw new PyCrash(`TypeError: '${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`)
}

/** Python sequence `<`: first unequal pair decides, else the shorter sequence is less. */
function seqLt(a: PyVal[], b: PyVal[]): boolean {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (!pyEq(a[i] as PyVal, b[i] as PyVal)) return pyLt(a[i] as PyVal, b[i] as PyVal)
  }
  return a.length < b.length
}

/** Python `x + 3` for the line arithmetic in same(). */
function addGap(x: PyVal): bigint | PyFloat {
  if (typeof x === 'boolean') return (x ? 1n : 0n) + LINE_GAP
  if (typeof x === 'bigint') return x + LINE_GAP
  if (x instanceof PyFloat) return new PyFloat(x.v + Number(LINE_GAP))
  if (typeof x === 'string' || Array.isArray(x)) throw new PyCrash(`TypeError: can only concatenate ${typeName(x)} (not "int") to ${typeName(x)}`)
  throw new PyCrash(`TypeError: unsupported operand type(s) for +: '${typeName(x)}' and 'int'`)
}

/** Python `a <= b` where b is a number. */
function pyLe(a: PyVal, b: bigint | PyFloat): boolean {
  if (!isNum(a)) throw new PyCrash(`TypeError: '<=' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`)
  const c = numCmp(a, b)
  return c === -1 || c === 0
}

/** Python iteration over `findings`: a list yields items, a str or dict yields str. */
function iterate(v: PyVal): PyVal[] {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') return Array.from(v)
  if (isDict(v)) return [...v.keys()]
  throw new PyCrash(`TypeError: '${typeName(v)}' object is not iterable`)
}

function asDict(v: PyVal): PyDict {
  if (isDict(v)) return v
  throw new PyCrash(`AttributeError: '${typeName(v)}' object has no attribute 'get'`)
}

/** Python repr(float). */
function floatRepr(f: number): string {
  if (Number.isNaN(f)) return 'nan'
  if (!Number.isFinite(f)) return f > 0 ? 'inf' : '-inf'
  if (f === 0) return Object.is(f, -0) ? '-0.0' : '0.0'
  const [mant, exp] = Math.abs(f).toExponential().split('e') as [string, string]
  const digits = mant.replace('.', '')
  const decpt = Number(exp) + 1
  const sign = f < 0 ? '-' : ''
  if (decpt > -4 && decpt <= 16) {
    if (decpt <= 0) return `${sign}0.${'0'.repeat(-decpt)}${digits}`
    if (decpt >= digits.length) return `${sign}${digits}${'0'.repeat(decpt - digits.length)}.0`
    return `${sign}${digits.slice(0, decpt)}.${digits.slice(decpt)}`
  }
  const e = decpt - 1
  const m = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits
  return `${sign}${m}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`
}

/** Python repr(str), approximating str.isprintable with Unicode general categories. */
function strRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = q
  for (const ch of s) {
    const cp = ch.codePointAt(0)!
    if (ch === q || ch === '\\') out += '\\' + ch
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (cp < 0x20 || cp === 0x7f || (cp > 0x7f && ch !== ' ' && /^[\p{C}\p{Z}]$/u.test(ch))) {
      out += cp < 0x100 ? `\\x${cp.toString(16).padStart(2, '0')}` : cp < 0x10000 ? `\\u${cp.toString(16).padStart(4, '0')}` : `\\U${cp.toString(16).padStart(8, '0')}`
    } else out += ch
  }
  return out + q
}

/** Python repr() of a JSON-shaped value. */
function pyRepr(v: PyVal): string {
  if (v === null) return 'None'
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (typeof v === 'bigint') return v.toString()
  if (v instanceof PyFloat) return floatRepr(v.v)
  if (typeof v === 'string') return strRepr(v)
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`
  return `{${[...v].map(([k, x]) => `${strRepr(k)}: ${pyRepr(x)}`).join(', ')}}`
}

/** Python str() of a JSON-shaped value (used by the f-string in check_report). */
const pyStr = (v: PyVal): string => (typeof v === 'string' ? v : pyRepr(v))

// ---------------------------------------------------------------- json.load / json.dump

class JSONDecodeError extends Error {}

/** Python's json.loads (strict): ints stay ints, NaN/Infinity accepted, last duplicate key wins in first position. */
export function pyLoads(s: string): PyVal {
  let i = 0
  const fail = (): never => {
    throw new JSONDecodeError(`at ${i}`)
  }
  const ws = (): void => {
    while (i < s.length && ' \t\n\r'.includes(s[i] as string)) i++
  }
  const NUM = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y
  const value = (): PyVal => {
    const c = s[i]
    if (c === '"') return str()
    if (c === '{') {
      i++
      const d: PyDict = new Map()
      ws()
      if (s[i] === '}') {
        i++
        return d
      }
      for (;;) {
        if (s[i] !== '"') fail()
        const k = str()
        ws()
        if (s[i] !== ':') fail()
        i++
        ws()
        d.set(k, value())
        ws()
        if (s[i] === '}') {
          i++
          return d
        }
        if (s[i] !== ',') fail()
        i++
        ws()
      }
    }
    if (c === '[') {
      i++
      const a: PyVal[] = []
      ws()
      if (s[i] === ']') {
        i++
        return a
      }
      for (;;) {
        ws()
        a.push(value())
        ws()
        if (s[i] === ']') {
          i++
          return a
        }
        if (s[i] !== ',') fail()
        i++
      }
    }
    for (const [lit, v] of [['null', null], ['true', true], ['false', false], ['NaN', new PyFloat(NaN)], ['Infinity', new PyFloat(Infinity)], ['-Infinity', new PyFloat(-Infinity)]] as const) {
      if (s.startsWith(lit, i)) {
        i += lit.length
        return v
      }
    }
    NUM.lastIndex = i
    const m = NUM.exec(s)
    if (!m) return fail()
    i += m[0].length
    return m[1] !== undefined || m[2] !== undefined ? new PyFloat(Number(m[0])) : BigInt(m[0])
  }
  const ESC: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
  const str = (): string => {
    i++
    let out = ''
    for (;;) {
      if (i >= s.length) fail()
      const c = s[i] as string
      if (c === '"') {
        i++
        return out
      }
      if (c.charCodeAt(0) < 0x20) fail()
      if (c !== '\\') {
        out += c
        i++
        continue
      }
      const e = s[i + 1]
      if (e === undefined) return fail()
      if (e === 'u') {
        const hex = s.slice(i + 2, i + 6)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail()
        out += String.fromCharCode(parseInt(hex, 16))
        i += 6
      } else if (e in ESC) {
        out += ESC[e]
        i += 2
      } else fail()
    }
  }
  ws()
  if (i >= s.length) fail()
  const v = value()
  ws()
  if (i !== s.length) fail()
  return v
}

/** json.dumps string with ensure_ascii: every UTF-16 unit outside ' '..'~' is escaped. */
function dumpStr(s: string): string {
  let out = '"'
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] as string
    const c = s.charCodeAt(i)
    if (ch === '"') out += '\\"'
    else if (ch === '\\') out += '\\\\'
    else if (c >= 0x20 && c <= 0x7e) out += ch
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch === '\b') out += '\\b'
    else if (ch === '\f') out += '\\f'
    else out += `\\u${c.toString(16).padStart(4, '0')}`
  }
  return out + '"'
}

/** json.dump(v, indent=2). */
export function pyDumps(v: PyVal, level = 0): string {
  if (v === null) return 'null'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'bigint') return v.toString()
  if (v instanceof PyFloat) {
    if (Number.isNaN(v.v)) return 'NaN'
    if (!Number.isFinite(v.v)) return v.v > 0 ? 'Infinity' : '-Infinity'
    return floatRepr(v.v)
  }
  if (typeof v === 'string') return dumpStr(v)
  const inner = '  '.repeat(level + 1)
  const outer = '  '.repeat(level)
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]'
    return `[\n${v.map((x) => inner + pyDumps(x, level + 1)).join(',\n')}\n${outer}]`
  }
  if (v.size === 0) return '{}'
  return `{\n${[...v].map(([k, x]) => `${inner}${dumpStr(k)}: ${pyDumps(x, level + 1)}`).join(',\n')}\n${outer}}`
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

/** load(): the parsed report, or the reason it is unavailable. */
export function loadReport(path: string): { data: PyDict | null; err: string | null } {
  let bytes: Uint8Array
  try {
    bytes = readFileSync(path)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? ''
    return { data: null, err: `unavailable: ${ERRNO[code] ?? 'OSError'}` }
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return { data: null, err: 'unavailable: UnicodeDecodeError' }
  }
  let data: PyVal
  try {
    data = pyLoads(text)
  } catch (error) {
    if (!(error instanceof JSONDecodeError)) throw error
    return { data: null, err: 'unavailable: JSONDecodeError' }
  }
  if (!isDict(data)) return { data: null, err: 'unavailable: not an object' }
  return { data, err: null }
}

function checkReport(data: PyDict, opts: PanelOptions, spent: bigint): string | null {
  const status = get(data, 'status')
  if (status !== 'ok') return `status: ${pyStr(status)}`
  if (!pyEq(get(data, 'base_sha'), opts.base) || !pyEq(get(data, 'head_sha'), opts.head)) return 'sha mismatch'
  if (opts.diffHash !== undefined && !pyEq(get(data, 'diff_hash'), opts.diffHash)) return 'diff hash mismatch'
  const tokens = get(data, 'tokens')
  if ((typeof tokens !== 'bigint' && typeof tokens !== 'boolean') || (typeof tokens === 'bigint' && tokens < 0n)) return 'tokens missing'
  if (spent + BigInt(tokens) > opts.budget) return 'over budget'
  for (const item of iterate(get(data, 'findings', []))) {
    const f = asDict(item)
    const axis = get(f, 'axis')
    if (typeof axis !== 'string' || !AXES.includes(axis)) return 'bad finding'
    const sev = get(f, 'severity')
    if (Array.isArray(sev) || isDict(sev)) throw new PyCrash(`TypeError: unhashable type: '${typeName(sev)}'`)
    if (typeof sev !== 'string' || !Object.hasOwn(SEVERITY, sev)) return 'bad finding'
    if (!truthy(get(f, 'file')) && !(pyEq(axis, 'Spec') && truthy(get(f, 'req_id')))) return 'finding without file or requirement'
  }
  return null
}

function same(a: PyDict, b: PyDict): boolean {
  if (!pyEq(get(a, 'axis'), get(b, 'axis'))) return false
  const af = get(a, 'file')
  const bf = get(b, 'file')
  if (!truthy(af) || !truthy(bf)) return !truthy(af) && !truthy(bf) && pyEq(get(a, 'req_id'), get(b, 'req_id'))
  if (!pyEq(af, bf)) return false
  const a0 = get(a, 'line_start', 0n)
  const a1 = get(a, 'line_end', a0)
  const b0 = get(b, 'line_start', 0n)
  const b1 = get(b, 'line_end', b0)
  return pyLe(a0, addGap(b1)) && pyLe(b0, addGap(a1))
}

const sevOf = (f: PyDict): bigint => SEVERITY[get(f, 'severity') as string] as bigint

function merge(valid: PyDict[]): PyDict[] {
  const groups: { kept: PyDict; idx: number; reviewers: Set<number> }[] = []
  valid.forEach((report, idx) => {
    for (const item of iterate(get(report, 'findings', []))) {
      const f = item as PyDict
      const group = groups.find((g) => same(g.kept, f))
      if (group === undefined) {
        groups.push({ kept: f, idx, reviewers: new Set([idx]) })
        continue
      }
      group.reviewers.add(idx)
      const rank = sevOf(f)
      const kept = sevOf(group.kept)
      if (rank > kept || (rank === kept && idx < group.idx)) {
        group.kept = f
        group.idx = idx
      }
    }
  })
  const n = valid.length
  const out = groups.map((g) => {
    const f: PyDict = new Map(g.kept)
    f.set('reviewer', get(valid[g.idx] as PyDict, 'reviewer', String(g.idx)))
    f.set('agreed', `${g.reviewers.size}/${n}`)
    const file = get(f, 'file')
    const key: PyVal[] = [-sevOf(f), -BigInt(g.reviewers.size), BigInt(g.idx), truthy(file) ? file : '', get(f, 'line_start', 0n)]
    return { key, f }
  })
  // Array.prototype.sort is stable; the comparator is Python tuple `<`.
  out.sort((x, y) => (seqLt(x.key, y.key) ? -1 : seqLt(y.key, x.key) ? 1 : 0))
  return out.map((t) => t.f)
}

/** The script's main() after argument parsing: stdout and stderr text, rc 0. */
export function mergePanel(paths: string[], opts: PanelOptions): { stdout: string; stderr: string; rc: number } {
  const valid: PyDict[] = []
  const rejected: PyVal[] = []
  let spent = 0n
  paths.forEach((path, i) => {
    if (i >= MAX_REVIEWERS) {
      rejected.push(new Map<string, PyVal>([['reviewer', path], ['reason', 'over reviewer limit']]))
      return
    }
    const { data, err: loadErr } = loadReport(path)
    const err = loadErr ?? checkReport(data as PyDict, opts, spent)
    if (err !== null) {
      const name = data !== null && truthy(data) ? get(data, 'reviewer', path) : path
      rejected.push(new Map<string, PyVal>([['reviewer', name], ['reason', err]]))
      return
    }
    const tokens = get(data as PyDict, 'tokens') as bigint | boolean
    spent += BigInt(tokens)
    valid.push(data as PyDict)
  })
  const total = Math.min(paths.length, MAX_REVIEWERS)
  const panel = valid.length >= 2 ? 'ok' : `degraded (${valid.length}/${total})`
  const doc: PyDict = new Map<string, PyVal>([
    ['panel', panel],
    ['valid', valid.map((r) => get(r, 'reviewer', ''))],
    ['rejected', rejected],
    ['tokens', spent],
    ['findings', merge(valid)],
  ])
  return { stdout: pyDumps(doc) + '\n', stderr: `panel: ${panel}\n`, rc: 0 }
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

/** The subset of argparse the script's parser exercises; errors carry argparse's message text. */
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
        if (k.explicit !== undefined) throw new UsageError(`argument -h/--help: ignored explicit argument ${strRepr(k.explicit)}`)
        return { help: true }
      }
      let value = k.explicit
      if (value === undefined) {
        if (i >= argv.length || (kinds[i] as (typeof kinds)[number]).kind !== 'A') throw new UsageError(`argument ${k.opt}: expected one argument`)
        value = argv[i++] as string
      }
      const dest = DEST[k.opt] as 'base' | 'head' | 'diffHash' | 'budget'
      if (dest === 'budget') {
        if (!/^\s*[+-]?\d+(?:_\d+)*\s*$/.test(value)) throw new UsageError(`argument --budget: invalid int value: ${strRepr(value)}`)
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

/** `zhrn check panel <argv>`; resolves the exit code. A PyCrash propagates, as the script's traceback would. */
export async function runPanel(argv: string[]): Promise<number> {
  const { stdout, stderr, rc } = panel(argv)
  process.stdout.write(stdout)
  process.stderr.write(stderr)
  return rc
}
