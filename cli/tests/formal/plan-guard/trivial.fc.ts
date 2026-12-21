// fast-check, pass variant: R7 proofIsTrivial of the real cli/src/plan/guard.ts.
// Run: (cd cli && bun --bun tests/formal/plan-guard/trivial.fc.ts); exit 0 pass, 10 violation.
import * as guard from '../../../src/plan/guard'
import { main } from '../_lib/fc'
import { trivialProps } from './trivial.props'

await main(() => trivialProps(guard), 500)
