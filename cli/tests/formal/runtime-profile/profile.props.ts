// fast-check properties of the runtimes.json validator (cli/src/runtime/profile.ts
// parseProfiles), written against the module so the pass check runs them on the real
// file and the broken check on a mutant of it. Coverage: property, sampled, real code.

import { array, asyncProperty, constant, constantFrom, integer, oneof, option, property, record, sample, tuple, uniqueArray, type Arbitrary } from 'fast-check'
import type * as Profile from '../../../src/runtime/profile'
import { RUNTIME_OPS } from '../../../src/runtime/profile'
import { SEED, type Prop } from '../_lib/fc'

type ProfileModule = Pick<typeof Profile, 'parseProfiles'>
type Raw = Record<string, unknown>

const marker = record({ env: constantFrom('A_ID', 'B_ID', 'TERM'), equals: option(constantFrom('x', 'y'), { nil: undefined }) }).map((m) =>
  m.equals === undefined ? { env: m.env } : m,
)
const ops = constant(Object.fromEntries(RUNTIME_OPS.map((op) => [op, `do ${op}`])))
/** A valid runtimes.json: names often collide, so the duplicate rule is exercised (unique here by construction). */
const valid: Arbitrary<{ version: 1; runtimes: Raw[] }> = uniqueArray(constantFrom('pi', 'codex', 't3', 'rex', 'herdr'), { minLength: 1, maxLength: 4 }).chain((names) =>
  tuple(...names.map((name) => record({ name: constant(name), axis: constantFrom('host', 'terminal'), kind: constantFrom('code', 'profile'), detect: array(marker, { minLength: 1, maxLength: 2 }), ops }))).map(
    (runtimes) => ({ version: 1 as const, runtimes: runtimes as Raw[] }),
  ),
)

/** One defect a validator must refuse, applied to entry i of a valid file. */
const DEFECTS: Record<string, (r: Raw[], i: number) => Raw[]> = {
  duplicate: (r, i) => [...r, { ...(r[i] as Raw) }],
  noMarker: (r, i) => r.map((x, k) => (k === i ? { ...x, detect: [] } : x)),
  blankEquals: (r, i) => r.map((x, k) => (k === i ? { ...x, detect: [{ env: 'A_ID', equals: ' ' }] } : x)),
  missingOp: (r, i) => r.map((x, k) => (k === i ? { ...x, ops: { ...(x.ops as Raw), spawn: undefined } } : x)),
  blankOp: (r, i) => r.map((x, k) => (k === i ? { ...x, ops: { ...(x.ops as Raw), tick: '  ' } } : x)),
  unknownOp: (r, i) => r.map((x, k) => (k === i ? { ...x, ops: { ...(x.ops as Raw), teleport: 'no' } } : x)),
  badAxis: (r, i) => r.map((x, k) => (k === i ? { ...x, axis: 'both' } : x)),
  badKind: (r, i) => r.map((x, k) => (k === i ? { ...x, kind: 'stub' } : x)),
}
const defective = tuple(valid, constantFrom(...Object.keys(DEFECTS)), integer({ min: 0, max: 3 })).map(([v, d, i]) => ({
  version: 1,
  runtimes: (DEFECTS[d] as (r: Raw[], i: number) => Raw[])(v.runtimes, i % v.runtimes.length),
  defect: d,
}))

const throws = (f: () => unknown) => {
  try {
    f()
    return false
  } catch (e) {
    return e instanceof Error && e.message.startsWith('runtimes.json: ')
  }
}

export function profileProps(m: ProfileModule): Record<string, Prop> {
  return {
    // A valid file parses to the same profiles, in order, from the object or its JSON text.
    acceptsValid: property(valid, (v) => {
      const a = m.parseProfiles(v)
      const b = m.parseProfiles(JSON.stringify(v))
      return JSON.stringify(a) === JSON.stringify(v.runtimes) && JSON.stringify(b) === JSON.stringify(a)
    }),
    // Every single defect is refused with a runtimes.json error, never accepted or crashed.
    refusesDefect: property(defective, (d) => throws(() => m.parseProfiles({ version: d.version, runtimes: d.runtimes }))),
    // A wrong version or a missing list is refused.
    refusesRoot: property(oneof(constant(null), constant('{}'), constant({ version: 2, runtimes: [] }), constant({ version: 1 })), (root) => throws(() => m.parseProfiles(root))),
    // Not vacuous: over this seed's 200 defective files, every defect kind occurs at least 10 times.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(defective, { seed: SEED, numRuns: 200 })
      return Object.keys(DEFECTS).every((d) => batch.filter((x) => x.defect === d).length >= 10)
    }) as unknown as Prop,
  }
}
