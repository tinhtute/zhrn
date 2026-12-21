// fast-check, pass variant: the refusal line format of the real cli/src/plan/refuse.ts.
// Run: (cd cli && bun --bun tests/formal/plan-refuse/refuse.fc.ts); exit 0 pass, 10 violation.
import * as refuse from '../../../src/plan/refuse'
import { main } from '../_lib/fc'
import { refuseProps } from './refuse.props'

await main(() => refuseProps(refuse))
