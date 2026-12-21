// fast-check, broken variant: panel.ts whose float repr drops the ".0" of an integral
// float, so 1.0 reads back as the int 1. `roundTrip` must fail.
import type * as Panel from '../../../src/check/panel'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { panelProps } from './panel.props'

await main(async () => panelProps(await mutant<typeof Panel>('src/check/panel.ts', [["'0'.repeat(decpt - digits.length)}.0`", "'0'.repeat(decpt - digits.length)}`"]])), 1000)
