// fast-check, pass variant: the close rule of the real cli/src/plan/contract.ts.
// Run: (cd cli && bun --bun tests/formal/plan-contract/close.fc.ts); exit 0 pass, 10 violation.
import * as contract from '../../../src/plan/contract'
import { main } from '../_lib/fc'
import { closeProps } from './close.props'

await main(() => closeProps(contract), 2000)
