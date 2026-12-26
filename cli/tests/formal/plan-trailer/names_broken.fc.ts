// fast-check, broken variants: trailer.ts ignores answers, says "close" without phases, or names the last phase planned.
import type * as Trailer from '../../../src/plan/trailer'
import { mainMutants } from '../_lib/mutant'
import { nameProps } from './trailer.props'

await mainMutants<typeof Trailer>('src/plan/trailer.ts', [
  ["r.kind !== 'p'", "r.kind !== 'p' && r.kind !== 'a'"],
  ["?? 'goal'", "?? 'close'"],
  ['old === null || old.phases.length === 0', 'old === null'],
], nameProps, 300)
