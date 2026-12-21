// fast-check, broken variant: refuse.ts fit() forgets the 3 bytes of the "..." it appends,
// so a clipped line can reach 163 bytes. `oneLineFits` must fail.
import type * as Refuse from '../../../src/plan/refuse'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { refuseProps } from './refuse.props'

await main(async () => refuseProps(await mutant<typeof Refuse>('src/plan/refuse.ts', [['Buffer.byteLength(rule) + 3 > room', 'Buffer.byteLength(rule) > room']])))
