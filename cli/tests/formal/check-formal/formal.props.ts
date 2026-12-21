// fast-check properties of `classify` in cli/src/check/formal.ts: the outcome of one
// finished checker run. Coverage: property, sampled, real code. The reference below is
// the five rules as FORMAL_HELP lists them, written out independently of the source.

import { array, constant, constantFrom, oneof, property, record } from 'fast-check'
import type * as Formal from '../../../src/check/formal'
import type { Prop } from '../_lib/fc'

type FormalModule = Pick<typeof Formal, 'classify'>
type Run = Parameters<FormalModule['classify']>[0]
type Opts = Parameters<FormalModule['classify']>[1]

const runArb = record({
  code: oneof(constant(null), constantFrom(0, 1, 2, 10, 12, 126, 127, 255)),
  signal: oneof(constant(null), constantFrom('SIGTERM' as const, 'SIGKILL' as const)),
  timedOut: oneof({ arbitrary: constant(false), weight: 4 }, constant(true)),
  spawnError: oneof({ arbitrary: constant(false), weight: 4 }, constant(true)),
  out: constantFrom('', 'Invariant violated', 'ok'),
}) as unknown as import('fast-check').Arbitrary<Run>

const optsArb = record({
  violationExit: oneof(constant(undefined), constantFrom(1, 10, 12)),
  violationMatch: oneof(constant(undefined), constant(/violated/m)),
}) as unknown as import('fast-check').Arbitrary<Opts>

/** FORMAL_HELP's table: timeout or signal, tool missing, pass, declared violation, else spec error. */
function reference(r: Run, o: Opts): string {
  if (r.timedOut || (r.code === null && r.signal !== null)) return 'inconclusive'
  if (r.spawnError || r.code === 126 || r.code === 127) return 'tool missing'
  if (r.code === 0) return 'pass'
  if (o.violationExit === undefined && o.violationMatch === undefined) return 'spec error'
  if (o.violationExit !== undefined && r.code !== o.violationExit) return 'spec error'
  if (o.violationMatch !== undefined && !o.violationMatch.test(r.out)) return 'spec error'
  return 'violation'
}

export function formalProps(m: FormalModule): Record<string, Prop> {
  return {
    // classify agrees with the table on every run and option set.
    table: property(runArb, optsArb, (r, o) => m.classify(r, o) === reference(r, o)),
    // A run is a violation only when the caller declared a violation signal.
    noUndeclaredViolation: property(runArb, (r) => m.classify(r, { violationExit: undefined, violationMatch: undefined }) !== 'violation'),
    // Not vacuous: each batch of 300 runs reaches every outcome.
    nonVacuous: property(array(record({ r: runArb, o: optsArb }), { minLength: 300, maxLength: 300 }), (batch) => {
      const seen = new Set(batch.map(({ r, o }) => m.classify(r, o)))
      return ['inconclusive', 'tool missing', 'pass', 'violation', 'spec error'].every((x) => seen.has(x as never))
    }),
  }
}
