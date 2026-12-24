// fast-check, broken variant: panel.ts whose number text drops the ".0" of an integral
// float, so 1.0 reads back as the integer 1. `roundTrip` must fail.
import type * as Panel from '../../../src/check/panel'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { panelProps, RESOLVED } from './panel.props'

await main(async () => panelProps(await mutant<typeof Panel>('src/check/panel.ts', [...RESOLVED, ['`${text}.0`', 'text']])), 1000)
