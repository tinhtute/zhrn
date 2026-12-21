// fast-check, pass variant: appendToLog of the real cli/src/plan/baseline.ts.
// Run: (cd cli && bun --bun tests/formal/plan-baseline/baseline.fc.ts); exit 0 pass, 10 violation.
import * as baseline from '../../../src/plan/baseline'
import { main } from '../_lib/fc'
import { baselineProps } from './baseline.props'

await main(() => baselineProps(baseline))
