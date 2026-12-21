// fast-check, pass variant: the block union of the real cli/src/plan/merge.ts.
// Run: (cd cli && bun --bun tests/formal/plan-merge/merge.fc.ts); exit 0 pass, 10 violation.
import * as merge from '../../../src/plan/merge'
import { main } from '../_lib/fc'
import { mergeProps } from './merge.props'

await main(() => mergeProps(merge))
