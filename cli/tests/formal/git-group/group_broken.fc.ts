// fast-check, broken variant: group.ts without the co-located source lookup, so every
// test-named file is a test even when its source is staged beside it.
// `testFollowsSource` must fail.
import type * as Group from '../../../src/git/group'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { groupProps } from './group.props'

await main(async () => groupProps(await mutant<typeof Group>('src/git/group.ts', [["return hasSource(file, present) ? 'code' : 'test'", "return 'test'"]])))
