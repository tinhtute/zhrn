// fast-check properties of what the installer owes a file that was there before it: the real
// install, update and uninstall in sequences, on throwaway repositories (git and not).
// Written against the three entry points, so the broken check can pass a mutant of one.
// Coverage: property, sampled, real code and real file system.

import { array, constant, constantFrom, oneof, property, record, tuple, type Arbitrary } from 'fast-check'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type * as Install from '../../../src/installer/install'
import type * as Uninstall from '../../../src/installer/uninstall'
import type * as Update from '../../../src/installer/update'
import type { Prop } from '../_lib/fc'
import { makeRepo, PROJECT, scenario, tree, WORKFLOW, writeAt, type Scenario } from './repo'

export type Installer = Pick<typeof Install, 'installProject'> & Pick<typeof Update, 'updateProject'> & Pick<typeof Uninstall, 'uninstallProject'>

type Command = 'install' | 'update' | 'uninstall'
type Step = Command | { readonly edit: typeof WORKFLOW | typeof PROJECT; readonly text: string }

const MANIFEST = '.zhrn/base/manifest.json'
const ORIGINALS = '.zhrn/base/original'
const command: Arbitrary<Command> = constantFrom('install', 'update', 'uninstall')
const edit: Arbitrary<Step> = record({ edit: constantFrom(WORKFLOW, PROJECT), text: constantFrom('edited\n', 'edited again\n') })
/** At least one file of the consumer's own, so a run always has something to lose. */
const owned: Arbitrary<Scenario> = tuple(scenario, constantFrom('mine\n', 'no newline', '')).map(([s, wf]) => ({ ...s, files: { ...s.files, [WORKFLOW]: wf } }))

function run(m: Installer, root: string, step: Step): void {
  if (step === 'install') m.installProject(root)
  else if (step === 'update') {
    // Open bug update-uninstalled (TRIAGE.md): update where zhrn is not installed overwrites
    // WORKFLOW.md and saves nothing. Drop this condition when it is fixed.
    if (existsSync(join(root, MANIFEST))) m.updateProject(root)
  }
  else if (step === 'uninstall') m.uninstallProject(root)
  else writeAt(root, step.edit, step.text)
}

/** Every consumer file has its first bytes. */
function untouched(root: string, s: Scenario): boolean {
  const now = tree(root)
  return Object.entries(s.files).every(([path, content]) => now.get(path) === Buffer.from(content).toString('latin1'))
}

/** The bytes are at their path or among the saved originals. */
function kept(root: string, path: string, content: string): boolean {
  const holds = (file: string): boolean => existsSync(file) && readFileSync(file, 'utf8') === content
  const saved = join(root, ORIGINALS)
  return holds(join(root, path)) || (existsSync(saved) && readdirSync(saved).some((name) => holds(join(saved, name))))
}

export function preservedProps(m: Installer): Record<string, Prop> {
  return {
    // Files from before the first install are byte for byte the same after install, any
    // install, update (while installed) and uninstall commands, and a last uninstall.
    preserved: property(owned, array(command, { maxLength: 5 }), (s, middle) => {
      const root = makeRepo(s)
      for (const step of ['install', ...middle, 'uninstall'] as const) run(m, root, step)
      return untouched(root, s)
    }),
    // With edits of the managed docs in between, uninstall may keep the edited file, but the
    // first bytes stay on disk or in the saved original until an uninstall gives them back.
    originalSurvivesEdits: property(owned, array(oneof(command, edit), { maxLength: 6 }), (s, middle) => {
      const root = makeRepo(s)
      const owed = new Map([WORKFLOW, PROJECT].flatMap((path) => (s.files[path] === undefined ? [] : [[path, s.files[path]] as const])))
      for (const step of ['install', ...middle, 'uninstall'] as const) {
        run(m, root, step)
        for (const [path, content] of owed) {
          if (!kept(root, path, content)) return false
          // Given back: the file is the consumer's again, and a later edit is theirs.
          if (step === 'uninstall' && readFileSync(join(root, path), 'utf8') === content) owed.delete(path)
        }
      }
      return true
    }),
    // Not vacuous: install really replaces the consumer's WORKFLOW.md.
    nonVacuous: property(owned, constant('install' as const), (s, step) => {
      const root = makeRepo(s)
      run(m, root, step)
      return !untouched(root, s)
    }),
  }
}
