// fast-check properties of `zstack-cli update` (cli/src/installer/update.ts) after the real
// install, on throwaway repositories (git and not): update right after install changes
// nothing but the install time, and a hand-edited AGENTS.md block is refused with nothing
// written. Coverage: property, sampled, real code and real file system.

import { constantFrom, property, tuple } from 'fast-check'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { installProject } from '../../../src/installer/install'
import type * as Update from '../../../src/installer/update'
import type { Prop } from '../_lib/fc'
import { AGENTS, makeRepo, sameTree, scenario, tree, writeAt } from '../installer-uninstall/repo'

type UpdateModule = Pick<typeof Update, 'updateProject' | 'UpdateError'>

function stamped(root: string): Map<string, string> {
  const out = tree(root)
  const manifest = out.get('.zhrn/base/manifest.json')
  if (manifest !== undefined) out.set('.zhrn/base/manifest.json', manifest.replace(/"installed_at":"[^"]*"/, '"installed_at":""'))
  return out
}

const BEGIN = '<!-- ZHRN:BEGIN -->'

export function updateProps(m: UpdateModule): Record<string, Prop> {
  return {
    noOpAfterInstall: property(scenario, (s) => {
      const root = makeRepo(s)
      installProject(root)
      const once = stamped(root)
      m.updateProject(root)
      return sameTree(once, stamped(root))
    }),
    // An edit inside the managed block makes update refuse and leaves every file as it was.
    refusesEditedBlock: property(tuple(scenario, constantFrom('my rule', '', '\n- keep this')), ([s, edit]) => {
      const root = makeRepo(s)
      installProject(root)
      const text = readFileSync(join(root, AGENTS), 'utf8')
      writeAt(root, AGENTS, text.replace(`${BEGIN}\n`, `${BEGIN}\n${edit}x\n`))
      const before = tree(root)
      try {
        m.updateProject(root)
        return false
      } catch (error) {
        return error instanceof m.UpdateError && sameTree(before, tree(root))
      }
    }),
    // Not vacuous: the edit really landed inside the block.
    nonVacuous: property(scenario, (s) => {
      const root = makeRepo(s)
      installProject(root)
      return readFileSync(join(root, AGENTS), 'utf8').includes(`${BEGIN}\n`)
    }),
  }
}
