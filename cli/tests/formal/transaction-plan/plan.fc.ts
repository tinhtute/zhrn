// fast-check, pass variant: rollback of the real cli/src/transaction/plan.ts.
// Run: (cd cli && bun --bun tests/formal/transaction-plan/plan.fc.ts); exit 0 pass, 10 violation.
import * as plan from '../../../src/transaction/plan'
import { main } from '../_lib/fc'
import { planProps } from './plan.props'

await main(() => planProps(plan), 200)
