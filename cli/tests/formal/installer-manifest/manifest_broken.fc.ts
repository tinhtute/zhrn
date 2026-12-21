// fast-check, broken variant: serialize keeps insertion order (no sort), so the same
// manifest can serialize to different bytes. `canonical` must fail.
import type * as Manifest from '../../../src/installer/manifest'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { manifestProps } from './manifest.props'

await main(async () => manifestProps(await mutant<typeof Manifest>('src/installer/manifest.ts', [['[...files.keys()].sort()', '[...files.keys()]']])))
