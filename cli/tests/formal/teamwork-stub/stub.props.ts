// fast-check properties of the typed-line rule the terminal adapters share
// (cli/src/teamwork/stub.ts oneLine, typedLine), written against the module so the pass
// check runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code.

import { array, asyncProperty, constant, constantFrom, integer, oneof, property, sample, string, tuple, type Arbitrary } from 'fast-check'
import type * as Stub from '../../../src/teamwork/stub'
import { SEED, type Prop } from '../_lib/fc'

type StubModule = Pick<typeof Stub, 'oneLine' | 'typedLine' | 'MAX_TYPED_BYTES'>

/** Every C0 control, DEL, CRLF pairs, and multibyte text (the byte limit counts UTF-8 bytes). */
const CONTROLS = [...Array.from({ length: 32 }, (_, i) => String.fromCharCode(i)), '\u007f', '\r\n']
const piece: Arbitrary<string> = oneof(constantFrom(...CONTROLS), constantFrom('a', ' ', '\u00e9', '\u{1f600}', '\u0080'), string({ maxLength: 4 }))
const text: Arbitrary<string> = array(piece, { maxLength: 12 }).map((ps) => ps.join(''))
/** Lines near the limit: n ASCII bytes plus a tail of multibyte characters. */
const nearLimit = (max: number): Arbitrary<string> =>
  tuple(integer({ min: max - 8, max: max + 2 }), constantFrom('', '\u00e9', '\u{1f600}', '\n')).map(([n, tail]) => 'x'.repeat(Math.max(0, n)) + tail)

// A terminal acts on every control char and DEL; none may reach it.
const ACTS = /[\u0000-\u001f\u007f]/

export function stubProps(m: StubModule): Record<string, Prop> {
  const refused = (s: string) => {
    try {
      m.typedLine(s, 'prompt')
      return false
    } catch (e) {
      return e instanceof Error && e.message.startsWith('prompt is ')
    }
  }
  return {
    // The typed line holds no control character and no DEL: no early Enter, no ^C, no ^U.
    noControl: property(text, (s) => !ACTS.test(m.oneLine(s))),
    // Every other character is kept in place: each control (or CRLF pair) becomes exactly one space.
    keepsText: property(text, (s) => m.oneLine(s) === s.replace(/\r\n/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ')),
    // typedLine refuses exactly the lines whose UTF-8 bytes exceed MAX_TYPED_BYTES; otherwise it returns oneLine.
    byteLimit: property(oneof(text, nearLimit(m.MAX_TYPED_BYTES)), (s) => {
      const over = Buffer.byteLength(m.oneLine(s)) > m.MAX_TYPED_BYTES
      return over ? refused(s) : m.typedLine(s, 'prompt') === m.oneLine(s)
    }),
    // Not vacuous: over this seed's 200 texts, at least 50 hold a control char; at least 10 near-limit lines are refused and 10 kept.
    nonVacuous: asyncProperty(constant(null), async () => {
      const texts = await sample(text, { seed: SEED, numRuns: 200 })
      const near = await sample(nearLimit(m.MAX_TYPED_BYTES), { seed: SEED, numRuns: 200 })
      const over = near.filter(refused).length
      return texts.filter((s) => ACTS.test(s)).length >= 50 && over >= 10 && near.length - over >= 10
    }) as unknown as Prop,
  }
}
