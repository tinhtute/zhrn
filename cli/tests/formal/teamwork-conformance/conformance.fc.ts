// fast-check, pass variant: the real cli/src/teamwork/conformance.ts against the mock
// runtime with injected faults. 100 runs: each run is a full exercise.
// Run: (cd cli && bun --bun tests/formal/teamwork-conformance/conformance.fc.ts); exit 0 pass, 10 violation.
import * as conformance from '../../../src/teamwork/conformance'
import { main } from '../_lib/fc'
import { conformanceProps } from './conformance.props'

await main(() => conformanceProps(conformance), 100)
