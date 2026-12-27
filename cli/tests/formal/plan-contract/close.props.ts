// fast-check properties of the close rule of a run contract (cli/src/plan/contract.ts closeProblem), written against
// the module so the pass check runs them on the real file and the broken check on mutants of it.
// Coverage: property, sampled, real code. The reference reads the answer lines itself, by the words of R5 and R11.

import { array, constantFrom, integer, oneof, property, record, type Arbitrary } from 'fast-check'
import type * as Contract from '../../../src/plan/contract'
import { contractHash, readPlan, type Plan } from '../../../src/plan/model'
import { UNTIL, type Ask, type Until } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Contract, 'closeProblem'>

const GOAL = '# demo\n\n## Goal\n- outcome: x\n- requirements:\n  - R1: x | acceptance: `true` | source: owner\n'
const MAY = { goal: ['owner', 'agent'], deploy: ['owner'], accept: ['client'], deploying: ['agent'], live: ['agent'] } as const
const ASKS = ['goal', 'deploy', 'accept', 'live'] as const
/** Commits by the content of the tree: 0 and 1 hold the same files apart from the plan, 2 others, 3 is unknown to git. */
const TREE = [0, 0, 1, null]
const sha = (n: number): string => String(n).repeat(40)
/** changedPathsArgs as git answers it for those commits. */
const diff = (from: string, to: string): string[] | null => {
  const [a, b] = [TREE[Number(from[0])], TREE[Number(to[0])]]
  return a === null || b === null ? null : ['.monows/plans/active/demo.md', ...(a === b ? [] : ['app.txt'])]
}

interface Line {
  ask: Ask
  yes: boolean
  by: string
  at: number
  current: boolean
}
interface Case {
  until: Until
  phases: boolean
  /** The commit each of the two phases was last judged on. */
  gates: number[]
  lines: Line[]
}
// Most lines are right, so that a plan that may close is reached often.
const mostly = <T>(right: T, ...wrong: T[]): Arbitrary<T> => integer({ min: 0, max: 11 }).chain((n) => (n > 0 ? constantFrom(right) : constantFrom(right, ...wrong)))
const line = (ask: Ask): Arbitrary<Line> => record({ ask: constantFrom(ask), yes: mostly(true, false), by: mostly<string>(MAY[ask][0], 'owner', 'client', 'agent'), at: mostly(0, 1, 2, 3), current: mostly(true, false) })
const caseArb: Arbitrary<Case> = record({
  until: constantFrom<Until>('live', 'live', 'live', ...UNTIL),
  phases: mostly(true, false),
  gates: array(constantFrom(0, 0, 1, 2, 3), { minLength: 2, maxLength: 2 }),
  first: record({ goal: array(line('goal'), { minLength: 1, maxLength: 2 }), deploy: array(line('deploy'), { minLength: 1, maxLength: 2 }), accept: array(line('accept'), { minLength: 1, maxLength: 2 }), live: array(line('live'), { minLength: 1, maxLength: 2 }) }),
  drop: mostly<Ask | null>(null, ...ASKS),
  // What a run writes after its live line, or before it: another deploy yes, no, or a deploy that began.
  more: array(record({ after: constantFrom(true, false), line: oneof(line('deploy'), line('deploying'), line('live')) }), { maxLength: 2 }),
}).map(({ until, phases, gates, first, drop, more }) => {
  const put = (after: boolean): Line[] => more.filter((m) => m.after === after).map((m) => m.line)
  return { until, phases, gates, lines: ASKS.flatMap((ask) => [...(ask === 'live' ? put(false) : []), ...(ask === drop ? [] : first[ask])]).concat(put(true)) }
})

function planOf({ until, phases, gates, lines }: Case): Plan {
  const head = ['---', 'zhrn-plan: 1', 'lane: tiny', 'until: ' + until, 'roles: owner client', ...(phases ? ['phase: build', 'phase: ship'] : [])]
  const bare = readPlan([...head, '---', ''].join('\n') + GOAL)
  if (!bare.ok) throw new Error(bare.rule)
  const hash = contractHash({ until, decides: 'owner', accepts: 'client' }, bare.plan.goal() as NonNullable<ReturnType<Plan['goal']>>)
  const seq = { goal: 0, deploy: 0, accept: 0, deploying: 0, live: 0 }
  const answers = lines.map((l) => ['a:', l.ask, (seq[l.ask] += 1), l.yes ? 'yes' : 'no', l.by, sha(l.at), l.current ? hash : 'f'.repeat(12)].join(' '))
  const judged = phases ? gates.map((at, i) => ['v:', ['build', 'ship'][i], 1, 'APPROVED gate same-session m', sha(at), 'e'.repeat(12)].join(' ')) : []
  const read = readPlan([...head, ...judged, ...answers, '---', ''].join('\n') + GOAL)
  if (!read.ok) throw new Error(read.rule)
  return read.plan
}

/** R5 and R11 in words: phases, and the last answer to each ask is a current yes from its role; the live commit is the approved one and holds what some phase was judged on, checked after the last deploy yes and the last deploy. */
function mayClose({ until, phases, gates, lines }: Case): boolean {
  if (!phases) return false
  const last = (ask: Ask): Line | undefined => lines.filter((l) => l.ask === ask).at(-1)
  const good = (ask: Ask): boolean => {
    const l = last(ask)
    return l !== undefined && l.yes && l.current && (MAY[ask] as readonly string[]).includes(l.by)
  }
  if (until !== 'live') return good('goal')
  const [deploy, accept, live] = (['deploy', 'accept', 'live'] as const).map((ask) => TREE[last(ask)?.at ?? 3])
  const checked = lines.filter((l) => l.ask === 'live' || l.ask === 'deploying' || (l.ask === 'deploy' && l.yes)).at(-1)?.ask === 'live'
  return checked && ASKS.every(good) && live !== null && deploy === live && accept === live && gates.some((at) => TREE[at] === live)
}

export function closeProps(m: M): Record<string, Prop> {
  const closes = (c: Case): boolean => m.closeProblem(planOf(c), 'demo', diff) === null
  return {
    closesOnlyApproved: property(caseArb, (c) => closes(c) === mayClose(c)),
    // Non-vacuous: live plans that may close, live plans that may not, and plans until less.
    nonVacuous: property(array(caseArb, { minLength: 60, maxLength: 60 }), (batch) => {
      const live = batch.filter((c) => c.until === 'live')
      return live.some(mayClose) && live.some((c) => !mayClose(c)) && live.length < batch.length
    }),
  }
}
