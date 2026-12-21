// The fast-check runner every `*.fc.ts` check ends with (plan formal-gate, R10).
// Exit 0: every property held. Exit 10: a counterexample, printed after a
// `[violation]` line. Exit 40: the check could not be built (SpecError). Any
// other exit (an uncaught throw is 1) is a harness error, never a violation.

import { assert, type Property } from 'fast-check'
import { SpecError } from './source'

/** Fixed so a run is reproducible; FC_SEED and FC_RUNS override for local exploration. */
export const SEED = Number(process.env.FC_SEED ?? 20261221)
export const RUNS = Number(process.env.FC_RUNS ?? 200)

export type Prop = Property<any>

export const EXIT_PASS = 0
export const EXIT_VIOLATION = 10
export const EXIT_SPEC = 40

export async function runProps(props: Record<string, Prop>, runs = RUNS): Promise<number> {
  for (const [name, prop] of Object.entries(props)) {
    try {
      await assert(prop, { seed: SEED, numRuns: runs })
    } catch (error) {
      // fast-check 5 reports a failed property only by this message; anything else is a harness error.
      const text = error instanceof Error ? error.message : String(error)
      if (!/^Property failed after \d+ tests/.test(text)) throw error
      // A property that threw, rather than returned false, still counts: the code under test threw.
      const cause = error instanceof Error && error.cause !== undefined ? `\ncause: ${String(error.cause)}` : ''
      console.log(`[violation] ${name}\n${text}${cause}`)
      return EXIT_VIOLATION
    }
    console.log(`[ok] ${name}: ${runs} runs, seed ${SEED}`)
  }
  return EXIT_PASS
}

/** The whole check: builds the properties, runs them, exits with the code above. */
export async function main(build: () => Promise<Record<string, Prop>> | Record<string, Prop>, runs?: number): Promise<never> {
  let props: Record<string, Prop>
  try {
    props = await build()
  } catch (error) {
    if (error instanceof SpecError) {
      console.error(`spec error: ${error.message}`)
      process.exit(EXIT_SPEC)
    }
    throw error
  }
  process.exit(await runProps(props, runs))
}
