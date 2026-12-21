// fast-check, pass variant: classify of the real cli/src/check/formal.ts.
// Run: (cd cli && bun --bun tests/formal/check-formal/formal.fc.ts); exit 0 pass, 10 violation.
import * as formal from '../../../src/check/formal'
import { main } from '../_lib/fc'
import { formalProps } from './formal.props'

await main(() => formalProps(formal), 1000)
