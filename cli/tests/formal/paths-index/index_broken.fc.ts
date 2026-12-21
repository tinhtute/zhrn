// fast-check, broken variant: paths/index.ts whose literal compare ignores case, so
// the escaped glob "a" also matches "A". `escapedOnlySelf` must fail.
import type * as Paths from '../../../src/paths/index'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { indexProps } from './index.props'

await main(async () => indexProps(await mutant<typeof Paths>('src/paths/index.ts', [['if (c !== sc) return NOMATCH', 'if (c.toLowerCase() !== sc.toLowerCase()) return NOMATCH']])), 2000)
