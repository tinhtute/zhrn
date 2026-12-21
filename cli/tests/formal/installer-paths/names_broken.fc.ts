// fast-check, broken variant: safePath stops escaping underscores, so `a/b` and `a_2Fb`
// get the same original-file name. `injective` must fail.
import type * as Paths from '../../../src/installer/paths'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { namesProps } from './names.props'

await main(async () => namesProps(await mutant<typeof Paths>('src/installer/paths.ts', [[".replaceAll('_', '__').replaceAll('/', '_2F')", ".replaceAll('/', '_2F')"]])))
