// fast-check, broken variant: migrate.ts takes the last baseline's rc on one SHA instead
// of the first non-zero one. `migrates` must fail.
import type * as Migrate from '../../../src/plan/migrate'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { migrateProps } from './migrate.props'

await main(async () =>
  migrateProps(await mutant<typeof Migrate>('src/plan/migrate.ts', [['old.baselines.find((line) => line.rc !== 0)?.rc ?? 0', '(old.baselines.at(-1) as { rc: number }).rc']])),
)
