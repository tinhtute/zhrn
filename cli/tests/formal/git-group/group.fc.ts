// fast-check, pass variant: the staged-file grouping of the real cli/src/git/group.ts.
// Run: (cd cli && bun --bun tests/formal/git-group/group.fc.ts); exit 0 pass, 10 violation.
import * as group from '../../../src/git/group'
import { main } from '../_lib/fc'
import { groupProps } from './group.props'

await main(() => groupProps(group))
