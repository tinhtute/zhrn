// fast-check, broken variants of risk.ts, each caught on its own by `exemptIffUp`: a change of build
// metadata alone (same precedence) is exempt; a bump that also changes another line is exempt.
import type * as Risk from '../../../src/check/risk'
import { mainMutants } from '../_lib/mutant'
import { riskProps } from './risk.props'

await mainMutants<typeof Risk>(
  'src/check/risk.ts',
  [
    ['&& order < 0', '&& order <= 0'],
    ['changed.length !== 1', 'changed.length < 1'],
  ],
  (m) => {
    const { exemptIffUp } = riskProps(m)
    return { exemptIffUp } as ReturnType<typeof riskProps>
  },
  40,
)
