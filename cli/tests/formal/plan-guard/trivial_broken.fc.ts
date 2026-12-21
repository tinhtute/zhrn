// fast-check, broken variant: guard.ts R7 also treats `bun ...` as a no-op, so a real proof
// counts as trivial. `sound` must fail.
import type * as Guard from '../../../src/plan/guard'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { trivialProps } from './trivial.props'

await main(async () => trivialProps(await mutant<typeof Guard>('src/plan/guard.ts', [['/^(echo|printf)(', '/^(echo|printf|bun)(']])), 500)
