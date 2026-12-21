// fast-check, broken variant: profile.ts without the duplicate-name rule, so two
// profiles of one name both load. `refusesDefect` must fail.
import type * as Profile from '../../../src/runtime/profile'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { profileProps } from './profile.props'

await main(async () => profileProps(await mutant<typeof Profile>('src/runtime/profile.ts', [['if (seen.has(name)) fail(', 'if (false) fail(']])))
