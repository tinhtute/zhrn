// fast-check properties of `zstack-cli install` (cli/src/installer/install.ts) on throwaway
// repositories (git and not), with pre-existing consumer files from the installer-uninstall
// generator: a second install changes nothing, and install twice → real uninstall still
// gives back the starting tree. Coverage: property, sampled, real code and real file system.

import { property } from 'fast-check'
import type * as Install from '../../../src/installer/install'
import { uninstallProject } from '../../../src/installer/uninstall'
import type { Prop } from '../_lib/fc'
import { makeRepo, sameTree, scenario, tree, WORKFLOW } from '../installer-uninstall/repo'

type InstallModule = Pick<typeof Install, 'installProject'>

/** The work tree with the manifest's install time blanked: each install stamps it anew by design. */
function stamped(root: string): Map<string, string> {
  const out = tree(root)
  const manifest = out.get('.zhrn/base/manifest.json')
  if (manifest !== undefined) out.set('.zhrn/base/manifest.json', manifest.replace(/"installed_at":"[^"]*"/, '"installed_at":""'))
  return out
}

export function installProps(m: InstallModule): Record<string, Prop> {
  return {
    // A second install on an installed repo writes nothing but the install time.
    idempotent: property(scenario, (s) => {
      const root = makeRepo(s)
      m.installProject(root)
      const once = stamped(root)
      m.installProject(root)
      return sameTree(once, stamped(root))
    }),
    // The second install must not relabel what the first one created as the consumer's.
    twiceThenUninstall: property(scenario, (s) => {
      const root = makeRepo(s)
      const before = tree(root)
      m.installProject(root)
      m.installProject(root)
      uninstallProject(root)
      return sameTree(before, tree(root))
    }),
    // Not vacuous: install writes WORKFLOW.md when the repo had none.
    nonVacuous: property(scenario, (s) => {
      const { [WORKFLOW]: _dropped, ...rest } = s.files
      const root = makeRepo({ ...s, files: rest })
      m.installProject(root)
      return tree(root).has(WORKFLOW)
    }),
  }
}
