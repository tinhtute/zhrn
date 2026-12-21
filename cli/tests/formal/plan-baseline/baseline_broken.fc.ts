// fast-check, broken variant: baseline.ts drops the entries when `## Log` is the last
// section of the file. `exactlyOnce` must fail.
import type * as Baseline from '../../../src/plan/baseline'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { baselineProps } from './baseline.props'

await main(async () => baselineProps(await mutant<typeof Baseline>('src/plan/baseline.ts', [['if (inlog) out += entries', 'if (false) out += entries']])))
