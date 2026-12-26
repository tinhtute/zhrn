// fast-check properties of the commit-message trailer helpers in cli/src/plan/trailer.ts,
// written against the module so the pass check runs them on the real file and the
// broken check on a mutant of it. Coverage: property, sampled, real code.

import { array, constant, oneof, property, record, stringMatching, tuple } from 'fast-check'
import type * as Trailer from '../../../src/plan/trailer'
import type { Prop } from '../_lib/fc'
import { answerArb, contractBlockArb } from '../plan-block/block.props'

type M = Pick<typeof Trailer, 'prepareMessage' | 'checkMessage'>

const SCISSORS = '# ------------------------ >8 ------------------------'
const slug = stringMatching(/^[a-z0-9][a-z0-9._-]{0,8}$/)
const phase = stringMatching(/^[a-z0-9][a-z0-9-]{0,6}$/)
const trailers = array(record({ slug, phase }), { maxLength: 3 })
const message = array(oneof(constant(''), constant('# comment'), constant('feat(x): y'), constant(SCISSORS), stringMatching(/^[ -~]{0,20}$/)), { maxLength: 6 }).map((l) => l.join('\n'))

export function trailerProps(m: M): Record<string, Prop> {
  return {
    // prepareMessage adds what is missing once; a second call changes nothing.
    idempotent: property(message, trailers, (msg, ts) => {
      const once = m.prepareMessage(msg, ts)
      return m.prepareMessage(once, ts) === once
    }),
    // A prepared message never draws a trailer refusal.
    satisfiesCheck: property(message, trailers, (msg, ts) => m.checkMessage(m.prepareMessage(msg, ts), ts).every((r) => r.field !== 'trailer')),
    // Non-vacuous: some messages need trailers added, and some scissors messages do too.
    nonVacuous: property(array(tuple(message, trailers), { minLength: 50, maxLength: 50 }), (batch) =>
      batch.some(([msg, ts]) => m.prepareMessage(msg, ts) !== msg) && batch.some(([msg, ts]) => msg.includes(SCISSORS) && m.prepareMessage(msg, ts) !== msg),
    ),
  }
}

const open = contractBlockArb.map((b) => ({ ...b, records: b.records.filter((r) => r.kind !== 'close' && r.kind !== 'abandon') }))

export function nameProps(m: Pick<typeof Trailer, 'trailerPhase'>): Record<string, Prop> {
  return {
    // The commit that adds an answer names its ask, with phases or without.
    answerNamesAsk: property(open, answerArb, (b, a) => m.trailerPhase(b, { ...b, records: [...b.records, { ...a, seq: 99 }] }) === a.ask),
    // Any other commit names "goal" exactly while the plan has no phases, and then a phase.
    goalBeforePhases: property(open, (b) => {
      const name = m.trailerPhase(b, b)
      return b.phases.length === 0 ? name === 'goal' : b.phases.some((p) => p.name === name)
    }),
    // The commit that plans the phases of a locked plan names the first one.
    firstPhase: property(open, (b) => {
      const locked = { ...b, phases: [], records: b.records.filter((r) => r.kind === 'a') }
      const planned = { ...b, records: b.records.filter((r) => r.kind !== 'v') }
      return b.phases.length === 0 || m.trailerPhase(locked, planned) === b.phases[0]?.name
    }),
  }
}
