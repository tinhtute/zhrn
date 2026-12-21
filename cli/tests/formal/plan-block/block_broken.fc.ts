// fast-check, broken variant: block.ts reads a p line's proofs in reverse order.
// The length check in serializeRecord still holds, so the error is silent; `roundTrip` must fail.
import type * as Block from '../../../src/plan/block'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { blockProps } from './block.props'

await main(async () => blockProps(await mutant<typeof Block>('src/plan/block.ts', [["rest.slice(tab + 1).split('\\t')", "rest.slice(tab + 1).split('\\t').reverse()"]])), 300)
