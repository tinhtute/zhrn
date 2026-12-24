// fast-check, pass variant: the names a contract plan gives its commits of the real cli/src/plan/trailer.ts.
// Run: (cd cli && bun --bun tests/formal/plan-trailer/names.fc.ts); exit 0 pass, 10 violation.
import * as trailer from '../../../src/plan/trailer'
import { main } from '../_lib/fc'
import { nameProps } from './trailer.props'

await main(() => nameProps(trailer), 300)
