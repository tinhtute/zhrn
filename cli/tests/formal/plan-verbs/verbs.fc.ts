// fast-check, pass variant: the writing verbs of the real cli/src/plan/verbs.ts.
// Run: (cd cli && bun --bun tests/formal/plan-verbs/verbs.fc.ts); exit 0 pass, 10 violation.
import * as verbs from '../../../src/plan/verbs'
import { main } from '../_lib/fc'
import { verbsProps } from './verbs.props'

await main(() => verbsProps(verbs), 100)
