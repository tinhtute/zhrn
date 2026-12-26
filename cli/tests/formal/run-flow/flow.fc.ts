// fast-check, pass variant: a run until live through the real verbs of cli/src/plan/verbs.ts.
// Run: (cd cli && bun --bun tests/formal/run-flow/flow.fc.ts); exit 0 pass, 10 violation.
import * as verbs from '../../../src/plan/verbs'
import { main } from '../_lib/fc'
import { flowProps } from './flow.props'

await main(() => flowProps(verbs), 1000)
