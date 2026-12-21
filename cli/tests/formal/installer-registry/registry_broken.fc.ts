// fast-check, broken variant: the registry keys a repo by its path as typed, not its real
// path, so a repo reached through a symlink is listed twice. `matchesSet` must fail.
import type * as Registry from '../../../src/installer/registry'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { registryProps } from './registry.props'

await main(async () => registryProps(await mutant<typeof Registry>('src/installer/registry.ts', [['return realpathSync(root)', 'return resolve(root)']])), 100)
