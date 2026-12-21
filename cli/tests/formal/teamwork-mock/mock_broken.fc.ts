// fast-check, broken variant: mock.ts accepts a send to a stopped agent, so a stopped
// session restarts without an explicit pickup. `lifecycle` must fail.
import type * as Mock from '../../../src/teamwork/mock'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { mockProps } from './mock.props'

await main(async () => mockProps(await mutant<typeof Mock>('src/teamwork/mock.ts', [["if (record.state === 'stopped') throw", 'if (false) throw']])))
