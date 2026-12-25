// fast-check, broken variant: uninstall counts an edited file it keeps as settled, so it drops the
// saved original. Without an edit every uninstall still works; `originalSurvivesEdits` must fail.
import { installProject } from '../../../src/installer/install'
import type * as Uninstall from '../../../src/installer/uninstall'
import { updateProject } from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { editsProps } from './preserved.props'

await main(async () => {
  const { uninstallProject } = await mutant<typeof Uninstall>('src/installer/uninstall.ts', [
    ["path, 'locally modified; delete manually if intended')", "path, 'locally modified; delete manually if intended')\n      resolved.add(path)"],
  ])
  return editsProps({ installProject, updateProject, uninstallProject })
}, 30)
