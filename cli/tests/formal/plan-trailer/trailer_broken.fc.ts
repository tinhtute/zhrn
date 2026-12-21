// fast-check, broken variant: trailer.ts no longer returns early when no trailer is
// missing, so every call adds a blank line. `idempotent` must fail.
import type * as Trailer from '../../../src/plan/trailer'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { trailerProps } from './trailer.props'

await main(async () => trailerProps(await mutant<typeof Trailer>('src/plan/trailer.ts', [['if (missing.length === 0) return message', 'if (false) return message']])), 1000)
