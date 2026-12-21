// fast-check, pass variant: the runtimes.json validator of the real cli/src/runtime/profile.ts.
// Run: (cd cli && bun --bun tests/formal/runtime-profile/profile.fc.ts); exit 0 pass, 10 violation.
import * as profile from '../../../src/runtime/profile'
import { main } from '../_lib/fc'
import { profileProps } from './profile.props'

await main(() => profileProps(profile))
