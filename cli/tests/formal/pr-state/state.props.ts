// fast-check properties of `zstack-cli pr state` (cli/src/pr/state.ts): the check rollup,
// jq's value order and the printed row, written against the module so the pass check
// runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code (gh is never run; rows are built from payloads).

import { array, asyncProperty, constant, constantFrom, integer, jsonValue, oneof, property, record, sample, string, tuple, type Arbitrary } from 'fast-check'
import type * as State from '../../../src/pr/state'
import { SEED, type Prop } from '../_lib/fc'

type StateModule = Pick<typeof State, 'jqCompare' | 'rollup' | 'stateRow' | 'formatRow' | 'oneLine'>
type Json = Parameters<StateModule['jqCompare']>[0]

/** Small pools on purpose: reruns of one check, equal start times and both check kinds collide often. */
const TIMES = [null, '2026-12-01T10:00:00Z', '2026-12-01T10:05:00Z', '2026-12-01T11:00:00Z']
const CONCLUSIONS = [null, 'SUCCESS', 'NEUTRAL', 'SKIPPED', 'FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'STALE']
const STATES = ['SUCCESS', 'FAILURE', 'ERROR', 'PENDING', 'EXPECTED']

interface Check { [k: string]: Json }
const checkRun: Arbitrary<Check> = record({
  __typename: constant('CheckRun'),
  workflowName: constantFrom(null, 'ci', 'lint'),
  name: constantFrom('build', 'test'),
  conclusion: constantFrom(...CONCLUSIONS),
  startedAt: constantFrom(...TIMES),
})
const statusContext: Arbitrary<Check> = record({
  __typename: constant('StatusContext'),
  context: constantFrom('ci/a', 'ci/b'),
  state: constantFrom(...STATES),
  startedAt: constantFrom(...TIMES),
})
const checks = array(oneof({ arbitrary: checkRun, weight: 3 }, { arbitrary: statusContext, weight: 1 }), { maxLength: 8 })

const PASS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED'])
const FAIL = new Set(['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])
const keyOf = (c: Check) => (c.__typename === 'StatusContext' ? `ctx/${c.context}` : `run/${c.workflowName ?? ''}/${c.name}`)
const verdictOf = (c: Check) =>
  c.__typename === 'StatusContext'
    ? c.state === 'SUCCESS' ? 'pass' : c.state === 'FAILURE' || c.state === 'ERROR' ? 'fail' : 'pending'
    : PASS.has(c.conclusion as string) ? 'pass' : FAIL.has(c.conclusion as string) ? 'fail' : 'pending'

/** The rollup restated from state.ts's header: per key the greatest startedAt, a tie to the later entry. */
function expected(cs: Check[]): { pass: number; fail: number; pending: number } {
  const latest = new Map<string, Check>()
  for (const c of cs) {
    const prev = latest.get(keyOf(c))
    if (prev === undefined || ((c.startedAt as string | null) ?? '') >= ((prev.startedAt as string | null) ?? '')) latest.set(keyOf(c), c)
  }
  const n = { pass: 0, fail: 0, pending: 0 }
  for (const c of latest.values()) n[verdictOf(c)]++
  return n
}

const sign = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0)
const json: Arbitrary<Json> = jsonValue({ maxDepth: 2 }) as Arbitrary<Json>
const small: Arbitrary<Json> = oneof(constantFrom<Json>(null, false, true, 0, 1, -1, '', 'a', '\u00e9', '\u{1f600}', [], {}), json)

export function stateProps(m: StateModule): Record<string, Prop> {
  return {
    // Each check counts once, by its latest run; ties go to the later entry in gh's list.
    latestRunWins: property(checks, (cs) => JSON.stringify(m.rollup(cs)) === JSON.stringify(expected(cs))),
    // jqCompare is a total order: reflexive, antisymmetric and transitive (max_by needs one).
    jqTotalOrder: property(tuple(small, small, small), ([a, b, c]) => {
      if (m.jqCompare(a, a) !== 0) return false
      if (sign(m.jqCompare(a, b)) !== -sign(m.jqCompare(b, a))) return false
      if (m.jqCompare(a, b) <= 0 && m.jqCompare(b, c) <= 0 && m.jqCompare(a, c) > 0) return false
      return true
    }),
    // A payload prints one row of exactly seven tab-separated cells, the counts last but one.
    rowShape: property(tuple(integer({ min: 1, max: 99999 }), constantFrom('OPEN', 'MERGED'), string(), checks), ([num, st, upd, cs]) => {
      const row = m.stateRow(JSON.stringify({ number: num, state: st, headRefOid: 'a'.repeat(40), statusCheckRollup: cs, updatedAt: upd }))
      const cells = row.split('\t')
      const n = expected(cs)
      return !row.includes('\n') && cells.length === 7 && cells[0] === String(num) && cells.slice(3, 6).join() === [n.pass, n.fail, n.pending].join()
    }),
    // A failed gh call is an ERROR row whose message is one line, never an empty one.
    errorRow: property(tuple(integer({ min: 1, max: 255 }), string()), ([rc, err]) => {
      const { line, error } = m.formatRow('42', { rc, stdout: '', stderr: err })
      const msg = line.split('\t').slice(2).join('\t')
      return error && line.startsWith('42\tERROR\t') && !/[\n]/.test(line) && msg !== '' && msg === m.oneLine(msg)
    }),
    // Not vacuous: over this seed's 200 lists, a rerun replaces an earlier run at least 20 times, and all three verdicts occur.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(checks, { seed: SEED, numRuns: 200 })
      const reruns = batch.filter((cs) => new Set(cs.map(keyOf)).size < cs.length).length
      const sums = batch.map((cs) => m.rollup(cs)).reduce((a, n) => ({ pass: a.pass + n.pass, fail: a.fail + n.fail, pending: a.pending + n.pending }))
      return reruns >= 20 && sums.pass > 0 && sums.fail > 0 && sums.pending > 0
    }) as unknown as Prop,
  }
}
