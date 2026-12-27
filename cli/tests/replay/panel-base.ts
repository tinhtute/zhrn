// Compares `zhrn check panel` with the hand-written version it replaced, read from git at
// BASE: the 11 goldens, then generated reports. Verdict, stdout and exit code must match,
// except the reason texts REWORDED lists. Two copies with a broken schema must differ.
// Not a `bun test` file: a shallow CI checkout has no BASE commit.
// Run: (cd cli && bun tests/replay/panel-base.ts [runs]); exit 0 same, 1 different.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { array, constant, constantFrom, integer, oneof, option, record, sample, shuffledSubarray, string, tuple, type Arbitrary } from 'fast-check'
import * as current from '../../src/check/panel'
import { mutant } from '../formal/_lib/mutant'
import { RESOLVED } from '../formal/check-panel/panel.props'
import { CLI_ROOT, FIXTURES } from '../unit/check/replay'

type Panel = Pick<typeof current, 'panel'>
type Case = { texts: (string | null)[]; argv: string[] }

const BASE = 'b59f5915ddd3aff9b1eb50e375644f85d1fdb625'
const RUNS = Number(process.argv[2] ?? 20_000)
const SEED = 20261224
const [A, H] = ['a'.repeat(40), 'b'.repeat(40)]

/** Every intended change: the old reason, and what the new one must look like. */
const REWORDED: [was: RegExp, now: RegExp][] = [
  [/^status: /, /^bad report: (Missing key|Expected string) at \["status"\]$/],
  [/^tokens missing$/, /^bad report: (Missing key|Expected .+) at \["tokens"\]$/],
  [/^bad finding$/, /^bad report: (Missing key|Expected .+) at \["(axis|severity)"\] in finding \d+$/],
  [/^finding without file or requirement$/, /^bad report: Expected a file, or a req_id on the Spec axis in finding \d+$/],
]
const REASON = /^ {6}"reason": (".*")$/

const dir = mkdtempSync(join(tmpdir(), 'zhrn-panel-base-'))
const text = (json: string): string => JSON.parse(json) as string

function run(module: Panel, c: Case): { rc: number; stdout: string } {
  try {
    const { rc, stdout } = module.panel(c.argv)
    return { rc, stdout }
  } catch {
    return { rc: 3, stdout: '' } // cli.ts turns a throw into exit 3 with nothing on stdout
  }
}

/** Null when the two runs agree; `seen` counts outcomes and reworded reasons. */
function difference(old: Panel, now: Panel, c: Case, seen: Map<string, number>): string | null {
  c.texts.forEach((t, i) => (t === null ? rmSync(join(dir, `r${i}.json`), { force: true }) : writeFileSync(join(dir, `r${i}.json`), t)))
  const [a, b] = [run(old, c), run(now, c)]
  const kind = a.rc !== 0 ? `exit ${a.rc}` : a.stdout.includes('"panel": "ok"') ? 'ok' : 'degraded'
  seen.set(kind, (seen.get(kind) ?? 0) + 1)
  if (a.rc === b.rc && a.stdout === b.stdout) return null
  const [x, y] = [a.stdout.split('\n'), b.stdout.split('\n')]
  const same =
    a.rc === b.rc &&
    x.length === y.length &&
    x.every((line, i) => {
      if (line === y[i]) return true
      const [was, is] = [REASON.exec(line)?.[1], REASON.exec(y[i] as string)?.[1]]
      if (was === undefined || is === undefined) return false
      const rule = REWORDED.find(([from, to]) => from.test(text(was)) && to.test(text(is)))
      if (rule === undefined) return false
      const key = `${String(rule[0])} -> ${text(is).replace(/\d+$/, 'N')}`
      seen.set(key, (seen.get(key) ?? 0) + 1)
      return true
    })
  return same ? null : `${JSON.stringify(c)}\n--- base rc=${a.rc}\n${a.stdout}--- now rc=${b.rc}\n${b.stdout}`
}

// ---------------------------------------------------------------- reports as text, so duplicates, order and spelling survive

const escaped = (hex: string): string => `"\\u${hex}"`
const numbers = ['0', '-0', '1', '3', '4', '7', '-1', '1.0', '2.5', '-0.0', '1e3', '1E400', '-1e400', '1e16', '123456789012345678', '9007199254740993', '-98765432109876543210', '0.00001', '1.5e-7', '1e-4', '5e-324', 'NaN', 'Infinity', '-Infinity']
const words = ['"a"', '"b"', '""', '"é/😀"', escaped('d800'), escaped('ffff'), escaped('007f'), '"\\t\\"\\\\"', '"n1"', '"s1"']
const wrong: Arbitrary<string> = oneof(
  constantFrom(...numbers),
  constantFrom(...words),
  string({ unit: 'binary', maxLength: 5 }).map((s) => JSON.stringify(s)),
  constantFrom('null', 'true', 'false', '[]', '{}', '["a"]', '["b", 1]', '[1.0]', '[[1], 2]', '{"k": 1}', '{"k": 1.0}', '{"2": [], "1": {}}'),
  // no JSON: a key that is no string, a string left open before an escaped number
  constantFrom('{1: 2}', '[{NaN: 2}]', '"a \\1', '"\\NaN', '"\\-Infinity'),
)

/** `good`, or 1 time in about `odds` a wrong-typed value, or 1 time in about `absent` nothing. */
const field = (key: string, good: Arbitrary<string>, odds: number, absent = odds): Arbitrary<string[]> =>
  oneof(
    { weight: odds, arbitrary: good.map((v) => [`"${key}": ${v}`]) },
    { weight: 1, arbitrary: wrong.map((v) => [`"${key}": ${v}`]) },
    { weight: Math.max(1, Math.round(odds / absent)), arbitrary: constant<string[]>([]) },
  )

const extras = array(
  tuple(constantFrom('x', '2', '1', '__proto__', 'é', 'reviewer', 'agreed', 'constructor', 'n1'), wrong).map(([k, v]) => `"${k}": ${v}`),
  { maxLength: 2 },
)

/** The fields in any order, now and then one of them written twice. */
function object(fields: Arbitrary<string[]>[]): Arbitrary<string> {
  return tuple(...fields, extras).chain((parts) => {
    const all = (parts as string[][]).flat()
    const twice = oneof({ weight: 5, arbitrary: constant<string[]>([]) }, { weight: 1, arbitrary: shuffledSubarray(all, { maxLength: Math.min(1, all.length) }) })
    return tuple(shuffledSubarray(all, { minLength: all.length }), twice).map(([order, again]) => `{${[...order, ...again].join(', ')}}`)
  })
}

const line = oneof(integer({ min: 0, max: 12 }).map(String), constantFrom(...numbers))
const finding = object([
  field('axis', constantFrom('"Spec"', '"Standards"'), 60),
  field('severity', constantFrom('"critical"', '"major"', '"minor"'), 60),
  field('file', constantFrom('"a"', '"a"', '"b"', '"é/😀"', escaped('ffff'), '""'), 25),
  field('req_id', constantFrom('"R1"', '"R2"'), 25, 5),
  field('line_start', line, 40, 10),
  field('line_end', line, 40, 10),
  field('evidence', constantFrom('"e"', '"é"'), 5),
])
const findings = oneof(
  { weight: 30, arbitrary: array(oneof({ weight: 60, arbitrary: finding }, { weight: 1, arbitrary: wrong }), { maxLength: 4 }).map((f) => `[${f.join(', ')}]`) },
  { weight: 1, arbitrary: wrong },
)
const report = object([
  field('reviewer', constantFrom('"r1"', '"r2"', '"é"'), 20),
  field('base_sha', constant(`"${A}"`), 60),
  field('head_sha', constant(`"${H}"`), 60),
  field('diff_hash', constantFrom('"h"', '"h"', '"h"', '"g"'), 20),
  field('status', constantFrom('"ok"', '"ok"', '"ok"', '"ok"', '"ok"', '"ok"', '"timeout"'), 40),
  field('tokens', oneof({ weight: 20, arbitrary: integer({ min: 0, max: 400 }).map(String) }, { weight: 1, arbitrary: constantFrom('9007199254740993', '-5') }), 40),
  field('findings', findings, 40),
])
/** A report with one character dropped, replaced or added, or cut short. */
const damaged = tuple(report, integer({ min: 0 }), constantFrom('', '"', ',', '}', ']', '0', ' ', '\n', '\\', 'NaN', String.fromCharCode(0xfeff)), constantFrom(0, 1, 1e9)).map(([r, n, put, drop]) => {
  const at = n % (r.length + 1)
  return r.slice(0, at) + put + r.slice(at + drop)
})

const generated: Arbitrary<Case> = record({
  texts: array(oneof({ weight: 30, arbitrary: report }, { weight: 3, arbitrary: damaged }, { weight: 1, arbitrary: wrong }, { weight: 1, arbitrary: constant(null) }), { minLength: 1, maxLength: 4 }),
  budget: constantFrom('1000', '1000', '500', '0', '18014398509481986', '18014398509481985', '100000000000000000000'),
  hash: option(constant('h')),
}).map(({ texts, budget, hash }) => ({
  texts,
  argv: ['--base', A, '--head', H, ...(hash === null ? [] : ['--diff-hash', hash]), '--budget', budget, ...texts.map((_, i) => join(dir, `r${i}.json`))],
}))

const cases: Case[] = readdirSync(join(FIXTURES, 'panel-merge-cases')).map((name) => {
  const c = JSON.parse(readFileSync(join(FIXTURES, 'panel-merge-cases', name), 'utf8')) as { reports: unknown[]; argv: string[] }
  return { texts: c.reports.map((r) => (r === null ? null : JSON.stringify(r))), argv: c.argv.map((a) => a.replaceAll('<DIR>', dir)) }
})
const goldens = cases.length
// Usage: help, then what exits 2.
const shas = ['--base', A, '--head', H]
for (const argv of [['--help'], [], shas, [...shas, '--budget', '1'], [...shas, '--budget', 'x', 'r.json'], [...shas, '--budget', '1', '--nope', 'r.json']]) cases.push({ texts: [], argv })
cases.push(...await sample(generated, { numRuns: RUNS, seed: SEED }))

let failed = false
try {
  const shown = spawnSync('git', ['show', `${BASE}:cli/src/check/panel.ts`], { cwd: CLI_ROOT, encoding: 'utf8' })
  if (shown.status !== 0) throw new Error(`cannot read the base panel: ${shown.stderr}`)
  writeFileSync(join(dir, 'base.ts'), shown.stdout)
  const base = (await import(join(dir, 'base.ts'))) as Panel
  const seen = new Map<string, number>()
  for (const c of cases) {
    const diff = difference(base, current, c, seen)
    if (diff === null) continue
    console.log(`DIFFERENT ${diff}`)
    failed = true
    break
  }
  console.log([...seen].sort().map(([k, n]) => `  ${n} ${k}`).join('\n'))
  for (const [from, to] of [
    ["Schema.Literals(['Spec', 'Standards'])", 'Schema.String'],
    ['Schema.isGreaterThanOrEqualToBigInt(0n)', 'Schema.isGreaterThanOrEqualToBigInt(-9n)'],
  ] as const) {
    const broken = await mutant<Panel>('src/check/panel.ts', [...RESOLVED, [from, to]])
    const at = cases.findIndex((c) => difference(base, broken, c, new Map()) !== null)
    console.log(at === -1 ? `NOT CAUGHT: ${from} -> ${to}` : `caught at case ${at}: ${from} -> ${to}`)
    failed ||= at === -1
  }
  console.log(`${failed ? 'FAIL' : 'ok'}: ${goldens} goldens, ${cases.length - goldens - RUNS} usage cases and ${RUNS} generated runs, seed ${SEED}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
