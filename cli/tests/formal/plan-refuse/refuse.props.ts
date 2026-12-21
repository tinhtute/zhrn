// fast-check properties of the refusal line format in cli/src/plan/refuse.ts (fit, through
// REFUSALS.blockMalformed), written against the module so the pass check runs them on the
// real file and the broken check on a mutant of it. Coverage: property, sampled, real code.

import { array, constantFrom, property, string } from 'fast-check'
import type * as Refuse from '../../../src/plan/refuse'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Refuse, 'REFUSALS' | 'formatRefusal'>

const bytes = (s: string): number => Buffer.byteLength(s)
/** BMP-only rules up to 200 units; size 'max' so long rules that need clipping are common. */
const rule = string({ unit: constantFrom('a', ' ', 'é', '中'), maxLength: 200, size: 'max' })

export function refuseProps(m: M): Record<string, Prop> {
  const line = (r: string): string => m.formatRefusal(m.REFUSALS.blockMalformed('p', 3, r, 'x.md'))
  return {
    // One line of at most 160 bytes (R3), ending in its only line break.
    oneLineFits: property(rule, (r) => {
      const l = line(r)
      return l.endsWith('\n') && !l.slice(0, -1).includes('\n') && bytes(l) <= 160
    }),
    // Non-vacuous: some rules are long enough to be clipped.
    nonVacuous: property(array(rule, { minLength: 20, maxLength: 20 }), (batch) => batch.some((r) => line(r).includes('...;'))),
  }
}

/** Not part of the pass check (see the report): with emoji, the clip can split a surrogate pair. */
export function surrogateProps(m: M): Record<string, Prop> {
  const astral = string({ unit: constantFrom('a', '中', '😀'), maxLength: 200, size: 'max' })
  return {
    wholeCodePoints: property(astral, (r) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(m.formatRefusal(m.REFUSALS.blockMalformed('p', 3, r, 'x.md')))),
  }
}
