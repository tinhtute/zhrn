// fast-check properties of R6 LANE-RAISE (cli/src/plan/guard.ts raiseLane), written against
// the module so the pass check runs them on the real file and the broken check on a mutant
// of it. Coverage: property, sampled, real code.

import { array, constantFrom, property } from 'fast-check'
import type * as Guard from '../../../src/plan/guard'
import type { Lane } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Guard, 'raiseLane'>

const RANK: Record<Lane, number> = { tiny: 0, normal: 1, 'high-risk': 2 }
const lane = constantFrom<Lane>('tiny', 'normal', 'high-risk')
const path = constantFrom('AGENTS.md', 'src/a.ts', 'cli/package.json', 'docs/x.md', 'scripts/ci/t.sh')
const GLOBS = ['scripts/ci/**', 'AGENTS.md', '*package.json', 'cli/package.json']
const EXEMPT = ['cli/package.json', 'AGENTS.md']

export function laneProps(m: M): Record<string, Prop> {
  return {
    // More changed paths never lower the lane, and the lane never drops below the declared one.
    monotone: property(lane, array(path), array(path), (d, p, q) => {
      const a = m.raiseLane(d, p, GLOBS, EXEMPT)
      return RANK[m.raiseLane(d, [...p, ...q], GLOBS, EXEMPT)] >= RANK[a] && RANK[a] >= RANK[d]
    }),
    // AGENTS.md is never exempt; an unresolved range (null) judges at high-risk.
    agentsNeverExempt: property(lane, (d) => m.raiseLane(d, ['AGENTS.md'], GLOBS, EXEMPT) === 'high-risk' && m.raiseLane(d, null, GLOBS, EXEMPT) === 'high-risk'),
    // Non-vacuous: both raised and unraised outcomes occur from a low lane.
    nonVacuous: property(array(array(path), { minLength: 30, maxLength: 30 }), (batch) => {
      const out = batch.map((p) => m.raiseLane('tiny', p, GLOBS, EXEMPT))
      return out.includes('tiny') && out.includes('high-risk')
    }),
  }
}
