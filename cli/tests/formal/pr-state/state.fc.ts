// fast-check, pass variant: the check rollup and row printing of the real cli/src/pr/state.ts.
// Run: (cd cli && bun --bun tests/formal/pr-state/state.fc.ts); exit 0 pass, 10 violation.
import * as state from '../../../src/pr/state'
import { main } from '../_lib/fc'
import { stateProps } from './state.props'

await main(() => stateProps(state))
