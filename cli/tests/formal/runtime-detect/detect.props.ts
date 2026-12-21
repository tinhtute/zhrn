// fast-check properties of runtime detection (cli/src/runtime/detect.ts) over the real
// profiles of runtimes.json, written against the module so the pass check runs them on
// the real file and the broken check on a mutant of it. Coverage: property, sampled, real code.

import { asyncProperty, constant, constantFrom, dictionary, property, sample, type Arbitrary } from 'fast-check'
import type * as Detect from '../../../src/runtime/detect'
import { loadProfiles, type RuntimeProfile } from '../../../src/runtime/profile'
import { SEED, type Prop } from '../_lib/fc'

type DetectModule = Pick<typeof Detect, 'detect' | 'DetectError'>
type Env = Record<string, string | undefined>

const PROFILES = loadProfiles()
const MARKERS = [...new Set(PROFILES.flatMap((p) => p.detect.map((d) => d.env)))]
const EQUALS = PROFILES.flatMap((p) => p.detect.flatMap((d) => (d.equals === undefined ? [] : [d.equals])))
const NAMES = PROFILES.map((p) => p.name)

/** Every marker of runtimes.json, set to '', a value it equals, or another value; sometimes ZHRN_HOST or ZHRN_TERMINAL. */
const env: Arbitrary<Env> = dictionary(
  constantFrom(...MARKERS, 'ZHRN_HOST', 'ZHRN_TERMINAL', 'UNRELATED'),
  constantFrom('', '1', 'other', ...EQUALS, ...NAMES, 'bogus'),
  { maxKeys: 5 },
).map((e) => ({ ...e }))

const on = (p: RuntimeProfile, e: Env) => p.detect.some((d) => e[d.env] !== undefined && e[d.env] !== '' && (d.equals === undefined || e[d.env] === d.equals))

export function detectProps(m: DetectModule): Record<string, Prop> {
  const run = (e: Env) => {
    try {
      return m.detect(e, PROFILES)
    } catch (error) {
      if (error instanceof m.DetectError) return 'refused' as const
      throw error
    }
  }
  return {
    // With no override, each axis picks the first matching profile in runtimes.json order (inner hosts first).
    // (A refused run is overrideWins's case: a bad override on either axis refuses the whole detection.)
    firstMatchWins: property(env, (e) => {
      const r = run(e)
      if (r === 'refused') return true
      return (['host', 'terminal'] as const).every((axis) => {
        const forced = e[axis === 'host' ? 'ZHRN_HOST' : 'ZHRN_TERMINAL']
        if (forced !== undefined && forced !== '') return true
        return r[axis]?.name === PROFILES.find((p) => p.axis === axis && on(p, e))?.name
      })
    }),
    // An override names the profile on its axis, or detection is refused; '' is no override.
    overrideWins: property(env, (e) => {
      const r = run(e)
      const bad = (['host', 'terminal'] as const).some((axis) => {
        const f = e[axis === 'host' ? 'ZHRN_HOST' : 'ZHRN_TERMINAL']
        return f !== undefined && f !== '' && !PROFILES.some((p) => p.axis === axis && p.name === f)
      })
      if (bad) return r === 'refused'
      if (r === 'refused') return false
      return (['host', 'terminal'] as const).every((axis) => {
        const f = e[axis === 'host' ? 'ZHRN_HOST' : 'ZHRN_TERMINAL']
        return f === undefined || f === '' || r[axis]?.name === f
      })
    }),
    // matched lists every matching profile per axis, in runtimes.json order.
    matchedExact: property(env, (e) => {
      const r = run(e)
      if (r === 'refused') return true
      const want = (axis: string) => PROFILES.filter((p) => p.axis === axis && on(p, e)).map((p) => p.name)
      return JSON.stringify(r.hosts) === JSON.stringify(want('host')) && JSON.stringify(r.terminals) === JSON.stringify(want('terminal'))
    }),
    // Not vacuous: over this seed's 200 environments, at least 10 match two hosts at once (nesting) and at least 10 are refused.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(env, { seed: SEED, numRuns: 200 })
      const nested = batch.filter((e) => PROFILES.filter((p) => p.axis === 'host' && on(p, e)).length >= 2).length
      const refused = batch.filter((e) => run(e) === 'refused').length
      return nested >= 10 && refused >= 10
    }) as unknown as Prop,
  }
}
