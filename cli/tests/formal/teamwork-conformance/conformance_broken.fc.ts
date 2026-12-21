// fast-check, broken variant: conformance.ts no longer requires a send after stop to be
// refused, so a runtime that silently restarts a stopped session passes. `exact` must fail.
import type * as Conformance from '../../../src/teamwork/conformance'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { conformanceProps } from './conformance.props'

await main(
  async () => conformanceProps(await mutant<typeof Conformance>('src/teamwork/conformance.ts', [['if (!restartRejected) throw', 'if (false) throw']])),
  100,
)
