// fast-check, broken variant: a second install saves the file again, so zstack-cli's bytes replace
// the consumer's saved original. One install and uninstall still works; `preserved` must fail.
import type * as Install from '../../../src/installer/install'
import { uninstallProject } from '../../../src/installer/uninstall'
import { updateProject } from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { preservedProps } from './preserved.props'

await main(async () => {
  const { installProject } = await mutant<typeof Install>('src/installer/install.ts', [
    ['!== ORIGIN_PREEXISTING || hasOriginal(root, path)) continue', '!== ORIGIN_PREEXISTING) continue'],
    ['destination: originalDestination(path), expectAbsent: true }', 'destination: originalDestination(path) }'],
  ])
  return preservedProps({ installProject, updateProject, uninstallProject })
}, 30)
