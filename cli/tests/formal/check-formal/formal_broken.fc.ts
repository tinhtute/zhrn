// fast-check, broken variant: formal.ts without the `declared` guard, so a failing run
// with no declared violation signal counts as a violation. `table` must fail.
import type * as Formal from '../../../src/check/formal'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { formalProps } from './formal.props'

await main(async () => formalProps(await mutant<typeof Formal>('src/check/formal.ts', [['return declared && exitOk && matchOk', 'return exitOk && matchOk']])), 1000)
