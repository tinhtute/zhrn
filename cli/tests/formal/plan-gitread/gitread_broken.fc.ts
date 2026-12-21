// fast-check, broken variant: gitread.ts paints down first parents only, so a merge base
// reached through a second parent is missed or replaced by an older one. `agreesWithGit` must fail.
import type * as GitRead from '../../../src/plan/gitread'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { gitreadProps } from './gitread.props'

await main(async () => gitreadProps(await mutant<typeof GitRead>('src/plan/gitread.ts', [['for (const parent of info(oid).parents) {', 'for (const parent of info(oid).parents.slice(0, 1)) {']])), 4)
