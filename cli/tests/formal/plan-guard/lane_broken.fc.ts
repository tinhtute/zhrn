// fast-check, broken variant: guard.ts raises the lane only when the last path matches a glob,
// so adding an unmatched path lowers it again. `monotone` must fail.
import type * as Guard from '../../../src/plan/guard'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { laneProps } from './lane.props'

await main(async () => laneProps(await mutant<typeof Guard>('src/plan/guard.ts', [['return paths.find(', 'return paths.slice(-1).find(']])), 500)
