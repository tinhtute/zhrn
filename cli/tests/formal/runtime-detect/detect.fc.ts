// fast-check, pass variant: the real cli/src/runtime/detect.ts over the real runtimes.json.
// Run: (cd cli && bun --bun tests/formal/runtime-detect/detect.fc.ts); exit 0 pass, 10 violation.
import * as detect from '../../../src/runtime/detect'
import { main } from '../_lib/fc'
import { detectProps } from './detect.props'

await main(() => detectProps(detect))
