// fast-check, pass variant: the real cli/src/plan/gitread.ts against the git binary.
// Run: (cd cli && bun --bun tests/formal/plan-gitread/gitread.fc.ts); exit 0 pass, 10 violation.
// Needs git on PATH (the CI runner has it). 4 seeded DAGs keep it near 2 s.
import * as gitread from '../../../src/plan/gitread'
import { main } from '../_lib/fc'
import { gitreadProps } from './gitread.props'

await main(() => gitreadProps(gitread), 4)
