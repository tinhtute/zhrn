// fast-check, pass variant: printRaw/parseRaw of the real cli/src/check/panel.ts.
// Run: (cd cli && bun --bun tests/formal/check-panel/panel.fc.ts); exit 0 pass, 10 violation.
import * as panel from '../../../src/check/panel'
import { main } from '../_lib/fc'
import { panelProps } from './panel.props'

await main(() => panelProps(panel), 1000)
