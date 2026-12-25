// fast-check, pass variant: a consumer's file survives any sequence of the real install, update and uninstall.
// Run: (cd cli && bun --bun tests/formal/installer-uninstall/preserved.fc.ts); exit 0 pass, 10 violation.
import { installProject } from '../../../src/installer/install'
import { uninstallProject } from '../../../src/installer/uninstall'
import { updateProject } from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { preservedProps } from './preserved.props'

await main(() => preservedProps({ installProject, updateProject, uninstallProject }), 30)
