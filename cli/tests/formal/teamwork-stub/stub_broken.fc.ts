// fast-check, broken variant: stub.ts lets ^C (U+0003) through to the terminal, which
// would kill the agent. `noControl` must fail.
import type * as Stub from '../../../src/teamwork/stub'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { stubProps } from './stub.props'

await main(async () => stubProps(await mutant<typeof Stub>('src/teamwork/stub.ts', [['[\\u0000-\\u001f\\u007f]', '[\\u0000-\\u0002\\u0004-\\u001f\\u007f]']])))
