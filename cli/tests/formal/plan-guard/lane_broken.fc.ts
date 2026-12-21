// fast-check, broken variant: guard.ts raises the lane only when every path matches a glob,
// so adding an unmatched path lowers it again. `monotone` must fail.
import type * as Guard from '../../../src/plan/guard'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { laneProps } from './lane.props'

await main(async () => laneProps(await mutant<typeof Guard>('src/plan/guard.ts', [['return paths.some(', 'return paths.every(']])), 500)
