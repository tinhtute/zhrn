// fast-check, broken variants: contract.ts closes without one of the four answers, on an answer from another role or
// on another Goal, on a live commit nobody approved or nobody judged, on a live check older than the last deploy yes, or without phases. `closesOnlyApproved` must fail for each.
import type * as Contract from '../../../src/plan/contract'
import { mainMutants } from '../_lib/mutant'
import { closeProps } from './close.props'

await mainMutants<typeof Contract>('src/plan/contract.ts', [
  ["(['goal', 'deploy', 'accept', 'live'] as const)", "(['deploy', 'accept', 'live'] as const)"],
  ["(['goal', 'deploy', 'accept', 'live'] as const)", "(['goal', 'deploy', 'accept'] as const)"],
  ['if (!mayAnswer(plan.block.contract, ask, last.by)) return', 'if (false) return'],
  ['return answered(plan, ask) ? null :', 'return true ? null :'],
  ['if (changed === null) return', 'if (false) return'],
  ['if (changed.length > 0) return', 'if (false) return'],
  ['if (unjudged === null) return', 'if (false) return'],
  ['return unjudged.paths.length === 0 ? null :', 'return true ? null :'],
  ["if (sinceDeploy(plan.block)?.ask !== 'live') return 'no live check after the last deploy yes'", ''],
  ["if (phases.length === 0) return 'the plan has no phases'", ''],
], closeProps, 2000)
