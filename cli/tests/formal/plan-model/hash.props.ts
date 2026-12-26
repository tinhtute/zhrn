// fast-check property of the contract hash (cli/src/plan/model.ts), written against the
// module so the pass check runs it on the real file and the broken check on mutants
// of it. Coverage: property, sampled, real code.

import { array, constantFrom, integer, property, record, type Arbitrary } from 'fast-check'
import type * as ModelModule from '../../../src/plan/model'
import { UNTIL } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'
import { contractArb } from '../plan-block/block.props'

type M = Pick<typeof ModelModule, 'readPlan' | 'contractHash'>

// The Goal as bytes, one character each: any byte, line breaks and high bytes often.
const byte = integer({ min: 0, max: 255 }).map((n) => String.fromCharCode(n))
const goalArb = array(record({ often: constantFrom(true, false), byte, common: constantFrom('\n', ' ', '#', '-', '\xc3', '\xa9', '\xff') }), { maxLength: 40 }).map((l) => `- outcome: ${l.map((c) => (c.often ? c.common : c.byte)).join('')}x`)

interface Edit {
  before: string
  after: string
}
/** A contract plan, and the same with one byte of until, roles or the Goal changed. */
const edit: Arbitrary<Edit> = record({ c: contractArb, goal: goalArb, part: constantFrom(0, 1, 2, 3), at: integer({ min: 0, max: 1000 }), to: integer({ min: 1, max: 255 }) }).map(({ c, goal, part, at, to }) => {
  const parts = [c.until, c.decides, c.accepts, goal]
  const text = ([until, decides, accepts, body]: string[]): string => `---\nzhrn-plan: 1\nlane: tiny\nuntil: ${until}\nroles: ${decides} ${accepts}\n---\n## Goal\n${body}\n\n## Log\n`
  const old = parts[part] as string
  const i = at % old.length
  const next = old.slice(0, i) + String.fromCharCode((old.charCodeAt(i) + to) % 256) + old.slice(i + 1)
  return { before: text(parts), after: text(parts.map((p, n) => (n === part ? next : p))) }
})

export function hashProps(m: M): Record<string, Prop> {
  /** The plan's contract hash; null when the plan is malformed or has no Goal, so no answer stands on it. */
  const hash = (text: string): string | null => {
    const read = m.readPlan(text)
    if (!read.ok) return null
    const goal = read.plan.goal()
    return goal === null || read.plan.block.contract === null ? null : m.contractHash(read.plan.block.contract, goal)
  }
  return {
    oneByteMovesIt: property(edit, ({ before, after }) => {
      const h = hash(before)
      return h !== null && hash(after) !== h
    }),
    // Two contracts that differ in until or in one role never share a hash: a changed byte of until is malformed, so a whole word is swapped here.
    contractMovesIt: property(contractArb, contractArb, goalArb, (a, b, goal) => {
      const g = { bytes: goal } as Parameters<M['contractHash']>[1]
      return UNTIL.every((until) => until === a.until || m.contractHash({ ...a, until }, g) !== m.contractHash(a, g)) && (a.decides === b.decides || m.contractHash({ ...a, decides: b.decides }, g) !== m.contractHash(a, g)) && (a.accepts === b.accepts || m.contractHash({ ...a, accepts: b.accepts }, g) !== m.contractHash(a, g))
    }),
    // Non-vacuous: some edits leave a plan that still has a hash.
    nonVacuous: property(array(edit, { minLength: 50, maxLength: 50 }), (batch) => batch.some(({ after }) => hash(after) !== null)),
  }
}
