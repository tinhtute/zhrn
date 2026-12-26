// fast-check, pass variant: the body reader of the real cli/src/plan/model.ts.
// Run: (cd cli && bun --bun tests/formal/plan-model/model.fc.ts); exit 0 pass, 10 violation.
import * as model from '../../../src/plan/model'
import { main } from '../_lib/fc'
import { modelProps } from './model.props'

await main(() => modelProps(model))
