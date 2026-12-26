// fast-check properties of the merge rule of a run (cli/src/pr/may-merge.ts planShortfall), written against the module so
// the pass check runs them on the real file and the broken check on mutants of it. CI is judged outside this function.
// Coverage: property, sampled, real code. The reference reads the case itself, by the words of R8.

import { asyncProperty, constantFrom, integer, property, record, sample, subarray, type Arbitrary } from 'fast-check'
import { proofSetHash } from '../../../src/plan/block'
import { contractHash, readPlan, type Plan } from '../../../src/plan/model'
import { PROOF_CLASSES, UNTIL, type ProofClass, type Until } from '../../../src/plan/types'
import type * as MayMerge from '../../../src/pr/may-merge'
import { SEED, type Prop } from '../_lib/fc'

type M = Pick<typeof MayMerge, 'planShortfall'>

const GOAL = '# demo\n\n## Goal\n- outcome: x\n- requirements:\n  - R1: x | acceptance: `true` | source: owner\n'
/** Commits by the content of the tree: 0 is the head and 1 holds the same files apart from the plan, 2 others, 3 is unknown to git. */
const TREE = [0, 0, 1, null]
const sha = (n: number): string => String(n).repeat(40)
const diff = (from: string, to: string): string[] | null => {
  const [a, b] = [TREE[Number(from[0])], TREE[Number(to[0])]]
  return a === null || b === null ? null : ['.monows/plans/active/demo.md', ...(a === b ? [] : ['app.txt'])]
}

interface Judged { verdict: string; mode: string; judge: string; at: number; current: boolean; classes: ProofClass[] }
interface Case { fix: boolean; until: Until | null; goal: boolean; deploy: number | null; by: string; accept: number | null; phases: [Judged, Judged | null] }

// Most parts are right, so that a plan that may merge is reached often.
const mostly = <T>(right: T, ...wrong: T[]): Arbitrary<T> => integer({ min: 0, max: 9 }).chain((n) => (n > 0 ? constantFrom(right) : constantFrom(right, ...wrong)))
const judged: Arbitrary<Judged> = record({
  verdict: mostly('APPROVED', 'APPROVE_WITH_REQUESTS', 'REQUEST_CHANGES', 'none'),
  mode: mostly('full', 'gate', 'bounded'),
  judge: mostly('independent', 'same-session'),
  at: mostly(1, 0, 2, 3),
  current: mostly(true, false),
  classes: integer({ min: 0, max: 2 }).chain((n) => (n > 0 ? constantFrom<ProofClass[]>(['output', 'integration', 'property']) : subarray([...PROOF_CLASSES], { minLength: 1 }))),
})
const caseArb: Arbitrary<Case> = record({
  fix: constantFrom(false, false, true),
  until: constantFrom<Until | null>('merged', 'merged', 'live', 'live', null, ...UNTIL),
  goal: mostly(true, false),
  deploy: mostly<number | null>(1, 0, 2, 3, null),
  by: mostly('owner', 'agent', 'client'),
  accept: mostly<number | null>(1, 0, 2, 3, null),
  one: judged,
  two: judged,
  both: constantFrom(true, false),
}).map(({ one, two, both, ...rest }) => ({ ...rest, phases: [one, both ? two : null] }))

function planOf({ until, goal, deploy, by, accept, phases }: Case): Plan {
  const named = phases.flatMap((phase, i) => (phase === null ? [] : [{ name: ['one', 'two'][i] as string, ...phase }]))
  const head = ['---', 'zhrn-plan: 1', 'lane: tiny', ...(until === null ? [] : ['until: ' + until, 'roles: owner client']), ...named.map(({ name }) => 'phase: ' + name)]
  const read = (lines: string[]): Plan => {
    const parsed = readPlan([...head, ...lines, '---', ''].join('\n') + GOAL)
    if (!parsed.ok) throw new Error(parsed.rule)
    return parsed.plan
  }
  const lines = named.flatMap(({ name, classes, verdict, mode, judge, at, current }) => [
    'p: ' + name + ' 1 ' + classes.join(',') + '\ttrue',
    ...(verdict === 'none' ? [] : [['v:', name, 1, verdict, mode, judge, 'opus', sha(at), current ? proofSetHash({ classes, proofs: ['true'] }) : 'f'.repeat(12)].join(' ')]),
  ])
  if (until === null) return read(lines)
  const hash = contractHash({ until, decides: 'owner', accepts: 'client' }, read([]).goal() as NonNullable<ReturnType<Plan['goal']>>)
  const yes = (ask: string, by: string, at: number | null): string[] => (at === null ? [] : [['a:', ask, 1, 'yes', by, sha(at), hash].join(' ')])
  return read([...lines, ...yes('goal', 'owner', goal ? 0 : null), ...(until === 'live' ? [...yes('deploy', by, deploy), ...yes('accept', 'client', accept)] : [])])
}

const here = (at: number | null): boolean => at === 0 || at === 1
/** The rule in words. A fix PR: the plan runs until merged and an independent agent approved this head in full. Any other: an independent agent approved this head in full, with an app verify and a formal check among its proofs, on a run that goes to a merge. */
function mayMerge({ fix, until, goal, deploy, by, accept, phases }: Case): boolean {
  const all = phases.filter((phase) => phase !== null)
  const approved = all.filter((p) => p.verdict.startsWith('APPROVE') && p.current)
  const full = approved.filter((p) => p.mode === 'full' && p.judge === 'independent' && here(p.at))
  const classes = full.flatMap((p) => p.classes)
  if (fix) return until === 'merged' && goal && approved.length === all.length && full.length > 0
  return (until === 'merged' || (until === 'live' && by === 'owner' && here(deploy) && here(accept))) && goal && approved.length === all.length &&
    classes.includes('integration') && ['property', 'model', 'proof'].some((c) => classes.includes(c as ProofClass))
}

export const mayMergeProps = (m: M): Record<string, Prop> => {
  const missing = (c: Case): string[] => m.planShortfall(planOf(c), 'demo', sha(0), diff, c.fix).map(({ field }) => field)
  return {
    // Nothing is missing exactly when every check stands.
    allowedOnlyWithAll: property(caseArb, (c) => (missing(c).length === 0) === mayMerge(c)),
    // Both answers are reached often, for both ends of a run and for a fix PR.
    nonVacuous: asyncProperty(constantFrom(0), async () => {
      const cases = await sample(caseArb, { numRuns: 800, seed: SEED })
      return ([['merged', false], ['live', false], ['merged', true]] as const).every(([until, fix]) => {
        const own = cases.filter((c) => c.until === until && c.fix === fix)
        const allowed = own.filter(mayMerge).length
        return allowed >= 15 && own.length - allowed >= 15
      })
    }),
  }
}
