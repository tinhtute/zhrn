// fast-check, pass variant: prepareMessage and checkMessage of the real cli/src/plan/trailer.ts.
// Run: (cd cli && bun --bun tests/formal/plan-trailer/trailer.fc.ts); exit 0 pass, 10 violation.
import * as trailer from '../../../src/plan/trailer'
import { main } from '../_lib/fc'
import { trailerProps } from './trailer.props'

await main(() => trailerProps(trailer), 1000)
