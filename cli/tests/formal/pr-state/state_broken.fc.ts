// fast-check, broken variant: state.ts keeps the earlier entry when two runs of one check
// share a start time (> where jq's max_by keeps the later). `latestRunWins` must fail.
import type * as State from '../../../src/pr/state'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { stateProps } from './state.props'

await main(async () =>
  stateProps(await mutant<typeof State>('src/pr/state.ts', [["alt(field(prev, 'startedAt'), '')) >= 0", "alt(field(prev, 'startedAt'), '')) > 0"]])),
)
