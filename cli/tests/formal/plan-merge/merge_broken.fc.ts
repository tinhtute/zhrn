// fast-check, broken variant: merge.ts with the clash check removed, so the side
// read first wins a key both sides hold with different bytes. `commutative` must fail.
import type * as Merge from '../../../src/plan/merge'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { mergeProps } from './merge.props'

await main(async () => mergeProps(await mutant<typeof Merge>('src/plan/merge.ts', [['else if (had.text !== text) {', 'else if (false) {']])))
