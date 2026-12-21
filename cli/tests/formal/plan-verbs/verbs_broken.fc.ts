// fast-check, broken variant: verbs.ts with close's lane rule removed, so a
// high-risk plan closes on a `--mode gate` approval. `safety` must fail.
import type * as Verbs from '../../../src/plan/verbs'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { verbsProps } from './verbs.props'

await main(async () => verbsProps(await mutant<typeof Verbs>('src/plan/verbs.ts', [['if (!laneOk(block, ph.name)) return refuse(', 'if (false) return refuse(']])), 100)
