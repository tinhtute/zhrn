// fast-check properties of the original-file names (cli/src/installer/paths.ts): safePath is
// injective, its name is the first one originalFileNames gives (install writes it there), and
// two different paths shaped like the managed set never share a name. Coverage: property, sampled, real code.

import { array, constantFrom, property } from 'fast-check'
import type * as Paths from '../../../src/installer/paths'
import { retiredLegacyPaths } from '../../../src/installer/retirement'
import type { Prop } from '../_lib/fc'

type PathsModule = Pick<typeof Paths, 'safePath' | 'originalFileNames'>

const pathOf = (alphabet: string[]) => array(constantFrom(...alphabet), { maxLength: 6 }).map((parts) => parts.join(''))
const any = pathOf(['a', '_', '/', '2', 'F', '_2F', '__'])
// The managed set has no underscore (see managed below); the legacy name is only unambiguous there.
const managedShape = pathOf(['a', '/', '2', 'F', '.', '.md'])
// Every path that gets a saved original: the four install copies, .gitattributes, and the retired playbooks.
const managed = ['.monows/WORKFLOW.md', '.monows/PROJECT.md', 'AGENTS.md', '.gitignore', '.gitattributes', ...retiredLegacyPaths]

export function namesProps(m: PathsModule): Record<string, Prop> {
  return {
    injective: property(any, any, (p, q) => p === q || m.safePath(p) !== m.safePath(q)),
    // The pair a lost underscore escape would merge: a slash and its spelled-out escape.
    escapes: property(any, (p) => { const q = p.replaceAll('/', '_2F'); return p === q || m.safePath(p) !== m.safePath(q) }),
    firstIsSafe: property(any, (p) => m.originalFileNames(p)[0] === `${m.safePath(p)}.orig`),
    disjoint: property(managedShape, managedShape, (p, q) => {
      if (p === q) return true
      const other = new Set(m.originalFileNames(q))
      return m.originalFileNames(p).every((name) => !other.has(name))
    }),
    // Not vacuous: the managed set itself is underscore free, so `disjoint` covers it.
    nonVacuous: property(constantFrom(...managed), (p) => !p.includes('_') && m.safePath('a/b') !== m.safePath('a_2Fb')),
  }
}

/** Not in the pass check (TRIAGE.md, legacy-name): a path with an underscore shares a name with one with a slash. */
export function legacyCollisionProps(m: PathsModule): Record<string, Prop> {
  return {
    disjointAny: property(any, any, (p, q) => {
      if (p === q) return true
      const other = new Set(m.originalFileNames(q))
      return m.originalFileNames(p).every((name) => !other.has(name))
    }),
  }
}
