// fast-check properties of the Python json port in cli/src/check/panel.ts: what
// pyDumps writes, pyLoads reads back as the same Python value (int vs float, -0.0,
// NaN, infinities, lone surrogates, dict order). Coverage: property, sampled, real code.

import { array, bigInt, boolean, constant, double, integer, letrec, oneof, property, string, tuple, uniqueArray, type Arbitrary } from 'fast-check'
import type * as Panel from '../../../src/check/panel'
import type { Prop } from '../_lib/fc'

type PanelModule = Pick<typeof Panel, 'pyLoads' | 'pyDumps' | 'PyFloat'>
type PyVal = Panel.PyVal

function valArb(m: PanelModule): Arbitrary<PyVal> {
  // Integral doubles on purpose: 1.0 must stay a float, the split Python keeps and JSON.stringify drops.
  const float = oneof(double(), integer().map(Number)).map((d) => new m.PyFloat(d))
  const { v } = letrec<{ v: PyVal }>((tie) => ({
    v: oneof(
      { depthSize: 'small' },
      constant(null),
      boolean(),
      bigInt(),
      float,
      string({ unit: 'binary', maxLength: 6 }),
      array(tie('v'), { maxLength: 3 }),
      uniqueArray(tuple(string({ maxLength: 4 }), tie('v')), { selector: (x) => x[0], maxLength: 3 }).map((e) => new Map(e)),
    ),
  }))
  return v
}

function same(m: PanelModule, a: PyVal, b: PyVal): boolean {
  if (a instanceof m.PyFloat && b instanceof m.PyFloat) return Object.is(a.v, b.v) || (Number.isNaN(a.v) && Number.isNaN(b.v))
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(m, x, b[i] as PyVal))
  if (a instanceof Map && b instanceof Map) {
    const [x, y] = [[...a], [...b]]
    return x.length === y.length && x.every(([k, v], i) => y[i]?.[0] === k && same(m, v, y[i]?.[1] as PyVal))
  }
  return a === b
}

export function panelProps(m: PanelModule): Record<string, Prop> {
  const arb = valArb(m)
  return {
    roundTrip: property(arb, (v) => same(m, m.pyLoads(m.pyDumps(v)), v)),
    // Not vacuous: each batch of 200 values holds a nonzero integral float and a non-empty container.
    nonVacuous: property(array(arb, { minLength: 200, maxLength: 200 }), (batch) => {
      const integral = batch.some((v) => v instanceof m.PyFloat && Number.isInteger(v.v) && v.v !== 0)
      const container = batch.some((v) => (Array.isArray(v) && v.length > 0) || (v instanceof Map && v.size > 0))
      return integral && container
    }),
  }
}
