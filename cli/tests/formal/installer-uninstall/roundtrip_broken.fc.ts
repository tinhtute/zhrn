// fast-check, broken variant: uninstall.ts never restores a pre-install original of
// WORKFLOW.md or PROJECT.md, so it keeps zstack-cli's bytes there. `roundTrip` must fail.
import type * as Uninstall from '../../../src/installer/uninstall'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { uninstallProps } from './roundtrip.props'

await main(async () => uninstallProps(await mutant<typeof Uninstall>('src/installer/uninstall.ts', [['if (origin === ORIGIN_PREEXISTING && original.bytes !== undefined) {', 'if (false) {']])), 30)
