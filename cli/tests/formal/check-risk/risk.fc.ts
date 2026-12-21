// fast-check, pass variant: the version-bump exemption of the real cli/src/check/risk.ts.
// Run: (cd cli && bun --bun tests/formal/check-risk/risk.fc.ts); exit 0 pass, 10 violation.
// 40 runs: each builds a temp git repo (about 40 ms a case).
import * as risk from '../../../src/check/risk'
import { main } from '../_lib/fc'
import { riskProps } from './risk.props'

await main(() => riskProps(risk), 40)
