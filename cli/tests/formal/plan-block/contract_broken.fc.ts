// fast-check, broken variants: block.ts swaps the two roles, or reads every answer as a yes.
// Each mutant must fail on its own, so this exits 10 only when every one does.
import type * as Block from '../../../src/plan/block'
import { EXIT_PASS, EXIT_VIOLATION, runProps } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import type { Mutation } from '../_lib/source'
import { contractProps } from './block.props'

const MUTATIONS: Mutation[] = [
  ['contract = { until, decides, accepts }', 'contract = { until, decides: accepts, accepts: decides }'],
  ['seq: Number(seq), answer, by', "seq: Number(seq), answer: 'yes', by"],
]
for (const mutation of MUTATIONS) {
  if ((await runProps(contractProps(await mutant<typeof Block>('src/plan/block.ts', [mutation])), 300)) !== EXIT_VIOLATION) {
    console.log(`not caught: ${mutation[1]}`)
    process.exit(EXIT_PASS)
  }
}
process.exit(EXIT_VIOLATION)
