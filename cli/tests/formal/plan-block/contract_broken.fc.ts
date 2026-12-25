// fast-check, broken variants: block.ts swaps the two roles, or reads every answer as a yes.
import type * as Block from '../../../src/plan/block'
import { mainMutants } from '../_lib/mutant'
import { contractProps } from './block.props'

await mainMutants<typeof Block>('src/plan/block.ts', [
  ['contract = { until, decides, accepts }', 'contract = { until, decides: accepts, accepts: decides }'],
  ['seq: Number(seq), answer, by', "seq: Number(seq), answer: 'yes', by"],
], contractProps, 300)
