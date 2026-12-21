// fast-check, pass variant: the block grammar of the real cli/src/plan/block.ts.
// Run: (cd cli && bun --bun tests/formal/plan-block/block.fc.ts); exit 0 pass, 10 violation.
import * as block from '../../../src/plan/block'
import { main } from '../_lib/fc'
import { blockProps } from './block.props'

await main(() => blockProps(block), 300)
