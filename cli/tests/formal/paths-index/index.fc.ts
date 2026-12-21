// fast-check, pass variant: globMatches and pathLists of the real cli/src/paths/index.ts.
// Run: (cd cli && bun --bun tests/formal/paths-index/index.fc.ts); exit 0 pass, 10 violation.
import * as paths from '../../../src/paths/index'
import { main } from '../_lib/fc'
import { indexProps } from './index.props'

await main(() => indexProps(paths), 2000)
