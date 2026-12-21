// fast-check, broken variant: the block's inside is sliced without dropping the legacy end
// marker, so the migrated AGENTS.md keeps it. `swapsMarkers` must fail.
import type * as Legacy from '../../../src/installer/legacy'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { migrateProps } from './migrate.props'

await main(async () => migrateProps(await mutant<typeof Legacy>('src/installer/legacy.ts', [['legacyBlock.length - LEGACY_BLOCK_END.length)', 'legacyBlock.length)']])))
