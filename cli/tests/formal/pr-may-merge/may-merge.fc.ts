// fast-check, pass variant: the merge rule of the real cli/src/pr/may-merge.ts.
// Run: (cd cli && bun --bun tests/formal/pr-may-merge/may-merge.fc.ts); exit 0 pass, 10 violation.
import * as mayMerge from '../../../src/pr/may-merge'
import { main } from '../_lib/fc'
import { mayMergeProps } from './may-merge.props'

await main(() => mayMergeProps(mayMerge))
