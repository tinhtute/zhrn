// fast-check, pass variant: R6 raiseLane of the real cli/src/plan/guard.ts.
// Run: (cd cli && bun --bun tests/formal/plan-guard/lane.fc.ts); exit 0 pass, 10 violation.
import * as guard from '../../../src/plan/guard'
import { main } from '../_lib/fc'
import { laneProps } from './lane.props'

await main(() => laneProps(guard), 500)
