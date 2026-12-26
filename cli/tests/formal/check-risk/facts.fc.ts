// fast-check, pass variant: the facts the real cli/src/check/risk.ts prints.
// Run: (cd cli && bun --bun tests/formal/check-risk/facts.fc.ts); exit 0 pass, 10 violation.
// 60 runs: each builds a temp git repo.
import * as risk from '../../../src/check/risk'
import { main } from '../_lib/fc'
import { factsProps } from './facts.props'

await main(() => factsProps(risk), 60)
