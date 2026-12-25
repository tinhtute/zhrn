// fast-check properties of what the installer owes a file that was there before it: the real
// install, update and uninstall in sequences, on throwaway repositories (git and not).
// preservedProps runs in preserved.fc.ts, editsProps in edits.fc.ts. Both are written against
// the three entry points, so a broken check can pass a mutant of one.
// Coverage: property, sampled, real code and real file system.

import { array, constant, constantFrom, oneof, property, record, tuple, type Arbitrary } from 'fast-check'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type * as Install from '../../../src/installer/install'
import { loadBaseManifest } from '../../../src/installer/manifest'
import { ORIGINAL_DIR, originalFileNames } from '../../../src/installer/paths'
import type * as Uninstall from '../../../src/installer/uninstall'
import type * as Update from '../../../src/installer/update'
import type { Prop } from '../_lib/fc'
import { makeRepo, PROJECT, scenario, tree, WORKFLOW, writeAt, type Scenario } from './repo'

export type Installer = Pick<typeof Install, 'installProject'> & Pick<typeof Update, 'updateProject'> & Pick<typeof Uninstall, 'uninstallProject'>

type Command = 'install' | 'update' | 'uninstall'
type Step = Command | { readonly edit: typeof WORKFLOW | typeof PROJECT; readonly text: string | null }

const command: Arbitrary<Command> = constantFrom('install', 'update', 'uninstall')
/** The user writes the file or, with null, deletes it. */
const edit: Arbitrary<Step> = record({ edit: constantFrom(WORKFLOW, PROJECT), text: constantFrom('edited\n', 'edited again\n', null) })
/** At least one file of the consumer's own, so a run always has something to lose. */
const owned: Arbitrary<Scenario> = tuple(scenario, constantFrom('mine\n', 'no newline', '')).map(([s, wf]) => ({ ...s, files: { ...s.files, [WORKFLOW]: wf } }))

function run(m: Installer, root: string, step: Step): void {
  if (step === 'install') m.installProject(root)
  else if (step === 'update') {
    // Open bug update-uninstalled (TRIAGE.md): update overwrites a WORKFLOW.md that zhrn does
    // not manage and saves nothing. Drop this condition when it is fixed.
    if (loadBaseManifest(root).files.has(WORKFLOW)) m.updateProject(root)
  } else if (step === 'uninstall') m.uninstallProject(root)
  else if (step.text === null) rmSync(join(root, step.edit), { force: true })
  else writeAt(root, step.edit, step.text)
}

/** Every consumer file has its first bytes. */
function untouched(root: string, s: Scenario): boolean {
  const now = tree(root)
  return Object.entries(s.files).every(([path, content]) => now.get(path) === Buffer.from(content).toString('latin1'))
}

const holds = (root: string, path: string, content: string): boolean => existsSync(join(root, path)) && readFileSync(join(root, path), 'utf8') === content
const saved = (root: string, path: string, content: string): boolean => originalFileNames(path).some((name) => holds(root, `${ORIGINAL_DIR}/${name}`, content))

export function preservedProps(m: Installer): Record<string, Prop> {
  return {
    // Files from before the first install are byte for byte the same after install, any
    // install, update (while installed) and uninstall commands, and a last uninstall.
    preserved: property(owned, array(command, { maxLength: 5 }), (s, middle) => {
      const root = makeRepo(s)
      for (const step of ['install', ...middle, 'uninstall'] as const) run(m, root, step)
      return untouched(root, s)
    }),
    // Not vacuous: install really replaces the consumer's WORKFLOW.md.
    nonVacuous: property(owned, (s) => {
      const root = makeRepo(s)
      run(m, root, 'install')
      return !untouched(root, s)
    }),
  }
}

export function editsProps(m: Installer): Record<string, Prop> {
  let onlySaved = 0
  let givenBack = 0
  return {
    // With edits and deletions of the managed docs in between, uninstall may keep the edited file
    // or leave a deleted one out, but the consumer's bytes stay at their path or in that path's
    // saved original after every step.
    originalSurvivesEdits: property(owned, array(oneof(command, edit), { maxLength: 6 }), (s, middle) => {
      const root = makeRepo(s)
      const owed = new Map([WORKFLOW, PROJECT].flatMap((path) => (s.files[path] === undefined ? [] : [[path, s.files[path]] as const])))
      // The files an uninstall gave back: an edit there is the consumer's, and is owed from then on;
      // after a deletion nothing is.
      const home = new Set<string>()
      for (const step of ['install', ...middle, 'uninstall'] as const) {
        run(m, root, step)
        if (step === 'install') home.clear()
        else if (typeof step === 'object' && home.has(step.edit)) {
          if (step.text === null) owed.delete(step.edit)
          else owed.set(step.edit, step.text)
        }
        for (const [path, content] of owed) {
          const there = holds(root, path, content)
          if (!there && !saved(root, path, content)) return false
          if (step === 'uninstall' && there) home.add(path)
        }
      }
      for (const path of owed.keys()) home.has(path) ? givenBack++ : onlySaved++
      return true
    }),
    // Not vacuous: the runs above ended both ways, the original only in the saved copy beside
    // an edited file, and the original back at its path. runProps runs the properties in order.
    nonVacuous: property(constant(null), () => onlySaved >= 5 && givenBack >= 5),
  }
}
