// fast-check, broken variants: merge.ts with the clash check removed, so the side read first wins a key both sides
// hold with different bytes (`commutative` must fail), or with answers that both sides added merged as the longer
// list alone (`answerOrder` must fail).
import type * as Merge from '../../../src/plan/merge'
import { RUNS } from '../_lib/fc'
import { mainMutants } from '../_lib/mutant'
import { mergeProps } from './merge.props'

await mainMutants<typeof Merge>('src/plan/merge.ts', [
  ['else if (had.text !== text &&', 'else if (false &&'],
  ['=== recordText(longest[i] as AnswerLine))) ? longest : null', '=== recordText(longest[i] as AnswerLine))) ? longest : longest'],
], mergeProps, RUNS)
