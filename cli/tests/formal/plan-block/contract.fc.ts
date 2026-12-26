// fast-check, pass variant: the contract and answer lines of the real cli/src/plan/block.ts.
// Run: (cd cli && bun --bun tests/formal/plan-block/contract.fc.ts); exit 0 pass, 10 violation.
import * as block from '../../../src/plan/block'
import { main } from '../_lib/fc'
import { contractProps } from './block.props'

await main(() => contractProps(block), 300)
