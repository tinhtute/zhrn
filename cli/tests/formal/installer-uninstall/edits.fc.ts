// fast-check, pass variant: a consumer's file is never lost when the managed docs are edited between the real install, update and uninstall.
// Run: (cd cli && bun --bun tests/formal/installer-uninstall/edits.fc.ts); exit 0 pass, 10 violation.
import { installProject } from '../../../src/installer/install'
import { uninstallProject } from '../../../src/installer/uninstall'
import { updateProject } from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { editsProps } from './preserved.props'

await main(() => editsProps({ installProject, updateProject, uninstallProject }), 30)
