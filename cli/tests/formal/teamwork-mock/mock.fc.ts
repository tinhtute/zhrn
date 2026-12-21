// fast-check, pass variant: the lifecycle of the real cli/src/teamwork/mock.ts.
// Run: (cd cli && bun --bun tests/formal/teamwork-mock/mock.fc.ts); exit 0 pass, 10 violation.
import * as mock from '../../../src/teamwork/mock'
import { main } from '../_lib/fc'
import { mockProps } from './mock.props'

await main(() => mockProps(mock))
