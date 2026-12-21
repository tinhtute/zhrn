// fast-check, broken variant: plan.ts whose rollback no longer deletes a file the plan
// created, so a failed plan leaves it behind. `rollbackKeepsFiles` must fail.
import type * as Plan from '../../../src/transaction/plan'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { planProps } from './plan.props'

await main(async () => planProps(await mutant<typeof Plan>('src/transaction/plan.ts', [['unlinkSync(backup.target)', 'void 0']])), 200)
