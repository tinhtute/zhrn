// fast-check, pass variant: the typed-line rule of the real cli/src/teamwork/stub.ts.
// Run: (cd cli && bun --bun tests/formal/teamwork-stub/stub.fc.ts); exit 0 pass, 10 violation.
import * as stub from '../../../src/teamwork/stub'
import { main } from '../_lib/fc'
import { stubProps } from './stub.props'

await main(() => stubProps(stub))
