// fast-check, pass variant: the contract hash of the real cli/src/plan/model.ts.
// Run: (cd cli && bun --bun tests/formal/plan-model/hash.fc.ts); exit 0 pass, 10 violation.
import * as model from '../../../src/plan/model'
import { main } from '../_lib/fc'
import { hashProps } from './hash.props'

await main(() => hashProps(model), 300)
