// fast-check, broken variant: risk.ts with `order < 0` relaxed to `order <= 0`, so a
// change of build metadata alone (same precedence) is exempt. `exemptIffUp` must fail.
import type * as Risk from '../../../src/check/risk'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { riskProps } from './risk.props'

await main(async () => riskProps(await mutant<typeof Risk>('src/check/risk.ts', [['&& order < 0', '&& order <= 0']])), 40)
