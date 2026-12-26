// `zhrn pr state PR [PR...]`: one row per pull request: state, head SHA and check rollup.
//
// Runs one `gh pr view PR --json number,state,headRefOid,statusCheckRollup,updatedAt`
// per argument, all at once, in the current directory's repository, and prints one
// tab-separated row per argument, in argument order:
//   NUMBER  STATE  HEAD_SHA  PASS  FAIL  PENDING  UPDATED_AT
// A PR whose gh call (or its JSON) fails prints instead:
//   ARG  ERROR  MESSAGE      (gh's stderr on one line)
// and the other rows still print.
//
// Rollup: each check counts once, by its latest run (greatest startedAt; on a tie the
// later one in gh's list, as jq's max_by). A CheckRun is keyed by workflow name plus
// check name, so a rerun replaces the earlier run while same-named jobs in different
// workflows stay apart; a StatusContext is keyed by its context. pass = conclusion
// SUCCESS, NEUTRAL or SKIPPED, or state SUCCESS; fail = conclusion FAILURE, CANCELLED,
// TIMED_OUT, ACTION_REQUIRED or STARTUP_FAILURE, or state FAILURE or ERROR; pending =
// anything else.
//
// Exit 0 when every row printed; 1 when any row is an ERROR row; 2 on bad usage.
//
// Named differences from the shell + jq original:
//   - the usage line names `zhrn pr state`;
//   - gh output that is not a JSON object (bad JSON, a string, an array, a non-object
//     rollup entry or a field @tsv refuses) gives an ERROR row with zhrn's message,
//     where the original printed jq's error (which held a temp-file path);
//   - a gh that cannot start gives `gh: command not found` (rc 127) or the spawn error;
//   - numbers print as JavaScript formats them, where jq 1.7 kept the JSON literal
//     text (`1.0`, `1E+3`); integer PR numbers up to 2^53 print the same;
//   - a gh killed by a signal gives `gh exited <128+signo>`, with no shell job notice;
//   - each gh call returns at its stdout's EOF, so a gh that leaves a child holding
//     stdout delays the row until that child exits (the original returned at once).

import { spawn } from 'node:child_process'
import { constants } from 'node:os'

export const PR_STATE_USAGE = 'usage: zhrn pr state PR [PR...]\n'
const FIELDS = 'number,state,headRefOid,statusCheckRollup,updatedAt'
const PASS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])
const FAIL = new Set(['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])

type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
type Obj = { [k: string]: Json }
type Verdict = 'pass' | 'fail' | 'pending'

class RowError extends Error {}

function isObj(v: Json): v is Obj {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/** jq's `.field` on an object or null; anything else is jq's "Cannot index" error. */
function field(v: Json, k: string): Json {
  if (v === null) return null
  if (!isObj(v)) throw new RowError(`cannot index ${Array.isArray(v) ? 'array' : typeof v} with "${k}"`)
  return v[k] ?? null
}

/** jq's `a // b`: b when a is null or false. */
function alt(a: Json, b: Json): Json {
  return a === null || a === false ? b : a
}

/** jq's type order: null < false < true < numbers < strings < arrays < objects. */
function rank(v: Json): number {
  if (v === null) return 0
  if (v === false) return 1
  if (v === true) return 2
  if (typeof v === 'number') return 3
  if (typeof v === 'string') return 4
  return Array.isArray(v) ? 5 : 6
}

/** jq's total order on JSON values (strings by code point). */
export function jqCompare(a: Json, b: Json): number {
  const ra = rank(a)
  const rb = rank(b)
  if (ra !== rb) return ra - rb
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'string' && typeof b === 'string') {
    // jq compares UTF-8 bytes, which orders as code points.
    return Buffer.compare(Buffer.from(a), Buffer.from(b))
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = jqCompare(a[i] as Json, b[i] as Json)
      if (c !== 0) return c
    }
    return a.length - b.length
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).sort()
    const kb = Object.keys(b).sort()
    const c = jqCompare(ka, kb)
    if (c !== 0) return c
    for (const k of ka) {
      const d = jqCompare(a[k] as Json, b[k] as Json)
      if (d !== 0) return d
    }
  }
  return 0
}

function verdict(check: Json): Verdict {
  if (field(check, '__typename') === 'StatusContext') {
    const s = field(check, 'state')
    return s === 'SUCCESS' ? 'pass' : s === 'FAILURE' || s === 'ERROR' ? 'fail' : 'pending'
  }
  const c = alt(field(check, 'conclusion'), '')
  return typeof c === 'string' && PASS.has(c) ? 'pass' : typeof c === 'string' && FAIL.has(c) ? 'fail' : 'pending'
}

function groupKey(check: Json): Json {
  return field(check, '__typename') === 'StatusContext'
    ? ['ctx', field(check, 'context')]
    : ['run', alt(field(check, 'workflowName'), ''), field(check, 'name')]
}

/** One verdict per check: group by key, keep the latest run (ties go to the later entry). */
export function rollup(checks: Json[]): { pass: number; fail: number; pending: number } {
  const latest = new Map<string, Json>()
  for (const c of checks) {
    const key = JSON.stringify(canonical(groupKey(c)))
    const prev = latest.get(key)
    if (prev === undefined || jqCompare(alt(field(c, 'startedAt'), ''), alt(field(prev, 'startedAt'), '')) >= 0) latest.set(key, c)
  }
  const n = { pass: 0, fail: 0, pending: 0 }
  for (const c of latest.values()) n[verdict(c)]++
  return n
}

/** Sorted object keys, so jq-equal keys stringify the same. */
function canonical(v: Json): Json {
  if (Array.isArray(v)) return v.map(canonical)
  if (isObj(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k] as Json)]))
  return v
}

/** One @tsv cell. */
function tsv(v: Json): string {
  if (v === null) return ''
  if (typeof v === 'boolean') return String(v)
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') return v.replace(/[\\\t\n\r]/g, (c) => ({ '\\': '\\\\', '\t': '\\t', '\n': '\\n', '\r': '\\r' })[c] as string)
  throw new RowError(`${Array.isArray(v) ? 'array' : 'object'} is not valid in a tsv row`)
}

/** The row for one `gh pr view --json` payload; throws RowError where jq would fail. */
export function stateRow(text: string): string {
  let pr: Json
  try {
    pr = JSON.parse(text) as Json
  } catch (e) {
    throw new RowError(`invalid JSON from gh: ${e instanceof Error ? e.message : String(e)}`)
  }
  const checks = alt(field(pr, 'statusCheckRollup'), [])
  if (!Array.isArray(checks)) throw new RowError('statusCheckRollup is not an array')
  const n = rollup(checks)
  return [field(pr, 'number'), field(pr, 'state'), field(pr, 'headRefOid'), n.pass, n.fail, n.pending, field(pr, 'updatedAt')]
    .map(tsv)
    .join('\t')
}

/** gh's stderr on one line: tabs and newlines to spaces, space runs squeezed, ends trimmed. */
export function oneLine(err: string): string {
  return err.replace(/[\t\n]/g, ' ').replace(/ +/g, ' ').replace(/^ /, '').replace(/ $/, '')
}

interface GhResult {
  rc: number
  stdout: string
  stderr: string
}

export function ghView(pr: string, fields = FIELDS): Promise<GhResult> {
  return new Promise((resolve) => {
    const out: Buffer[] = []
    const err: Buffer[] = []
    let child
    try {
      child = spawn('gh', ['pr', 'view', pr, '--json', fields], { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) {
      resolve({ rc: 127, stdout: '', stderr: e instanceof Error ? e.message : String(e) })
      return
    }
    child.stdout.on('data', (b: Buffer) => out.push(b))
    child.stderr.on('data', (b: Buffer) => err.push(b))
    child.on('error', (e: NodeJS.ErrnoException) => {
      resolve({ rc: 127, stdout: '', stderr: e.code === 'ENOENT' ? 'gh: command not found' : e.message })
    })
    child.on('close', (code, signal) => {
      resolve({
        rc: code ?? (signal ? 128 + (constants.signals[signal as keyof typeof constants.signals] ?? 0) : 1),
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      })
    })
  })
}

/** The printed line for one argument and whether it is an ERROR row. */
export function formatRow(pr: string, r: GhResult): { line: string; error: boolean } {
  let row = ''
  let err = r.stderr
  if (r.rc === 0) {
    err = ''
    // jq prints nothing for empty input: that is an ERROR row with the rc fallback.
    if (r.stdout.trim() !== '') {
      try {
        row = stateRow(r.stdout)
      } catch (e) {
        if (!(e instanceof RowError)) throw e
        err = e.message
      }
    }
  }
  if (row !== '') return { line: row, error: false }
  const msg = oneLine(err)
  return { line: `${pr}\tERROR\t${msg === '' ? `gh exited ${r.rc}` : msg}`, error: true }
}

export async function runPrState(argv: string[]): Promise<number> {
  if (argv.length === 0) {
    process.stderr.write(PR_STATE_USAGE)
    return 2
  }
  const results = await Promise.all(argv.map((pr) => ghView(pr)))
  let status = 0
  let out = ''
  argv.forEach((pr, i) => {
    const { line, error } = formatRow(pr, results[i] as GhResult)
    out += `${line}\n`
    if (error) status = 1
  })
  process.stdout.write(out)
  return status
}
