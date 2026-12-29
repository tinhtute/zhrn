// fast-check properties of `zstack-cli uninstall` (cli/src/installer/uninstall.ts) after the real
// `zstack-cli install`, on throwaway repositories (git and not). Written against the uninstall
// module, so the pass check runs the real file and the broken check a mutant of it, both
// after the real install. Coverage: property, sampled, real code and real file system.

import { boolean, constantFrom, property, subarray, tuple } from 'fast-check'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { installProject } from '../../../src/installer/install'
import type * as Uninstall from '../../../src/installer/uninstall'
import type { Prop } from '../_lib/fc'
import { AGENTS, GITATTRIBUTES, GITIGNORE, hooks, makeRepo, PROJECT, sameTree, scenario, tree, WORKFLOW, writeAt, type Scenario } from './repo'

type UninstallModule = Pick<typeof Uninstall, 'uninstallProject'>

const gitConfig = (root: string): string => {
  const path = join(root, '.git', 'config')
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

/** Install then uninstall; returns the before/after work trees, git config and hook lists. */
function roundTrip(m: UninstallModule, s: Scenario) {
  const root = makeRepo(s)
  const before = { tree: tree(root), config: gitConfig(root), hooks: hooks(root) }
  installProject(root)
  const output = m.uninstallProject(root).output
  return { root, output, before, after: { tree: tree(root), config: gitConfig(root), hooks: hooks(root) } }
}

const EDITABLE = [WORKFLOW, PROJECT, AGENTS, GITIGNORE, GITATTRIBUTES] as const

// The inputs the scenario generator keeps tidy (repo.ts): a .gitignore without a final newline
// or with blank-line runs (gitignore-bytes) and a blank AGENTS.md (empty-agents), with git and without.
const untidyGitignore = constantFrom('a', 'a\n\n', 'a\n\n\n\nb\n')
const blankAgents = constantFrom('', '  \n', '\n')

export function uninstallProps(m: UninstallModule): Record<string, Prop> {
  return {
    // install → uninstall leaves the work tree, the git config and the hooks dir as they were, byte for byte.
    roundTrip: property(scenario, (s) => {
      const { before, after } = roundTrip(m, s)
      return sameTree(before.tree, after.tree) && before.config === after.config && before.hooks.join() === after.hooks.join()
    }),
    // A line the consumer added to a managed file after install is still there after uninstall.
    keepsEdits: property(tuple(scenario, subarray([...EDITABLE], { minLength: 1 })), ([s, edited]) => {
      const root = makeRepo(s)
      installProject(root)
      const present = edited.filter((path) => existsSync(join(root, path)))
      for (const path of present) writeAt(root, path, `${readFileSync(join(root, path), 'utf8')}edit-${path}\n`)
      m.uninstallProject(root)
      return present.every((path) => existsSync(join(root, path)) && readFileSync(join(root, path), 'utf8').includes(`edit-${path}`))
    }),
    // gitignore-bytes: a pre-existing .gitignore comes back byte for byte, final newline and blank lines included.
    gitignoreBytes: property(untidyGitignore, boolean(), (gi, git) => {
      const { before, after } = roundTrip(m, { git, files: { [GITIGNORE]: gi } })
      return sameTree(before.tree, after.tree)
    }),
    // empty-agents: a pre-existing empty or whitespace-only AGENTS.md is kept, not deleted.
    emptyAgents: property(blankAgents, boolean(), (ag, git) => {
      const { before, after } = roundTrip(m, { git, files: { [AGENTS]: ag } })
      return sameTree(before.tree, after.tree)
    }),
    // Not vacuous: each scenario with its own WORKFLOW.md is restored to it, and without one the created file is removed.
    nonVacuous: property(scenario, (s) => {
      const own = roundTrip(m, { ...s, files: { ...s.files, [WORKFLOW]: 'mine\n' } }).output
      const { [WORKFLOW]: _dropped, ...rest } = s.files
      const created = roundTrip(m, { ...s, files: rest }).output
      return /^restored {3}\.monows\/WORKFLOW\.md/m.test(own) && /^removed {4}\.monows\/WORKFLOW\.md/m.test(created)
    }),
  }
}
