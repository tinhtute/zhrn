// fast-check, pass variant: install → uninstall round trip of the real cli/src/installer/uninstall.ts.
// Run: (cd cli && bun --bun tests/formal/installer-uninstall/roundtrip.fc.ts); exit 0 pass, 10 violation.
import * as uninstall from '../../../src/installer/uninstall'
import { main } from '../_lib/fc'
import { uninstallProps } from './roundtrip.props'

await main(() => uninstallProps(uninstall), 30)
