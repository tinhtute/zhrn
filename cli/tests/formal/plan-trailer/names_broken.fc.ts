// fast-check, broken variants: trailer.ts ignores answers, says "close" without phases, or names the last phase planned.
// Each mutant must fail on its own, so this exits 10 only when every one does.
import type * as Trailer from '../../../src/plan/trailer'
import { EXIT_PASS, EXIT_VIOLATION, runProps } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import type { Mutation } from '../_lib/source'
import { nameProps } from './trailer.props'

const MUTATIONS: Mutation[] = [
  ["r.kind !== 'p'", "r.kind !== 'p' && r.kind !== 'a'"],
  ["?? 'goal'", "?? 'close'"],
  ['old === null || old.phases.length === 0', 'old === null'],
]
for (const mutation of MUTATIONS) {
  if ((await runProps(nameProps(await mutant<typeof Trailer>('src/plan/trailer.ts', [mutation])), 300)) !== EXIT_VIOLATION) {
    console.log(`not caught: ${mutation[1]}`)
    process.exit(EXIT_PASS)
  }
}
process.exit(EXIT_VIOLATION)
