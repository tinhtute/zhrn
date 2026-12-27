// fast-check, broken variant: where the reader's own walk does not find a, mergeBase answers
// b's parent instead of asking `git merge-base`. `agreesWithGit` must fail.
import type * as GitRead from '../../../src/plan/gitread'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { gitreadProps } from './gitread.props'

await main(async () => gitreadProps(await mutant<typeof GitRead>('src/plan/gitread.ts', [["return run('merge-base', a, b)", "return ask('info', b + '^').then((parent) => parent?.oid ?? null)"]])), 4)
