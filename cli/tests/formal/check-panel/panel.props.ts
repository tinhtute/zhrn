// fast-check properties of the JSON reader and writer in cli/src/check/panel.ts: what
// printRaw writes, parseRaw reads back as the same value (integer vs float, -0.0, NaN,
// infinities, lone surrogates, key order). Coverage: property, sampled, real code.

import { array, bigInt, boolean, constant, double, integer, letrec, oneof, property, string, tuple, uniqueArray, type Arbitrary } from 'fast-check'
import type * as Panel from '../../../src/check/panel'
import type { Prop } from '../_lib/fc'
import type { Mutation } from '../_lib/source'

type PanelModule = Pick<typeof Panel, 'parseRaw' | 'printRaw' | 'plain'>
type Raw = Panel.Raw

/** A mutant runs from a temp directory, where the package name does not resolve. */
export const RESOLVED: Mutation[] = ['effect/Result', 'effect/Schema'].map((name) => [`'${name}'`, `'${Bun.resolveSync(name, import.meta.dir)}'`])

/** A float as JSON text; the ".0" keeps 1.0 a float. */
function floatSource(d: number): string {
  if (Object.is(d, -0)) return '-0.0'
  const text = String(d)
  return /^-?\d+$/.test(text) ? `${text}.0` : text
}

const numberArb: Arbitrary<{ source: string; value: bigint | number }> = oneof(
  bigInt().map((value) => ({ source: String(value), value })),
  // Integral doubles on purpose: 1.0 must stay a float, the split JSON.stringify drops.
  oneof(double(), integer().map(Number)).map((value) => ({ source: floatSource(value), value })),
)

const { v: valueArb } = letrec<{ v: Raw }>((tie) => ({
  v: oneof(
    { depthSize: 'small' },
    constant(null),
    boolean(),
    numberArb.map((n) => `n${n.source}`),
    string({ unit: 'binary', maxLength: 6 }).map((s) => `s${s}`),
    array(tie('v'), { maxLength: 3 }),
    uniqueArray(tuple(oneof(string({ maxLength: 4 }), integer().map(String), constant('__proto__')).map((k) => `s${k}`), tie('v')), { selector: (x) => x[0], maxLength: 3 }).map((e) => Object.fromEntries(e)),
  ),
}))

export function panelProps(m: PanelModule): Record<string, Prop> {
  return {
    // The first pass settles each number's spelling; after it nothing may change, key order included.
    roundTrip: property(valueArb, (v) => {
      const once = m.parseRaw(m.printRaw(v))
      return JSON.stringify(m.parseRaw(m.printRaw(once))) === JSON.stringify(once) && Bun.deepEquals(m.plain(once), m.plain(v), true)
    }),
    numbers: property(numberArb, ({ source, value }) => Object.is(m.plain(m.parseRaw(m.printRaw(m.parseRaw(source)))), value)),
    // Not vacuous: each batch of 200 numbers holds a nonzero integral float and an integer a double cannot hold.
    nonVacuous: property(
      array(numberArb, { minLength: 200, maxLength: 200 }),
      (batch) => batch.some(({ value }) => Number.isInteger(value) && value !== 0) && batch.some(({ value }) => typeof value === 'bigint' && BigInt(Number(value)) !== value),
    ),
  }
}
