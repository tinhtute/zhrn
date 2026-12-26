// fast-check properties of cli/src/paths/index.ts: oracle-free laws of the bash-glob
// port (globMatches) and the AGENTS.md path-list parser (pathLists) against a reference
// line parser. Coverage: property, sampled, real code. The port's agreement with bash
// itself is not checked here: runners ship other bash versions than the 5.3 it ports.

import { array, boolean, constant, constantFrom, oneof, property, record, string, tuple } from 'fast-check'
import type * as Paths from '../../../src/paths/index'
import type { Prop } from '../_lib/fc'

type PathsModule = Pick<typeof Paths, 'globMatches' | 'GlobError' | 'pathLists' | 'PATH_LIST_KEYS'>

// Case pairs (a/A) and every glob metacharacter, so escaping and literal compare both matter.
const ch = constantFrom('a', 'A', 'b', '/', '.', '*', '?', '[', ']', '(', ')', '!', '@', '+', '\\', '-')
const pathArb = string({ unit: ch, minLength: 1, maxLength: 6 })
const seg = string({ unit: constantFrom('a', 'A', 'b', '.', '-'), minLength: 1, maxLength: 3 })

/** (p, q): independent, or equal but for the case of one letter (so only the literal compare tells them apart). */
const pairArb = oneof(
  tuple(pathArb, pathArb),
  tuple(pathArb, pathArb).map(([x, y]) => [`${x}a${y}`, `${x}A${y}`] as [string, string]),
)

/** A glob that matches exactly `p`: every metacharacter backslash-escaped, letters left bare. */
const escape = (p: string): string => p.replace(/[*?[\]()!@+\\-]/g, (c) => `\\${c}`)

// One AGENTS.md line: a key (sometimes misspelt or indented), CR or not, items with backticks and blanks.
const item = oneof(seg, seg.map((s) => `\`${s}\``), constant(''), constant(' '))
const lineArb = record({
  key: constantFrom('Always-review', 'High-risk', 'Review-exempt', 'always-review', 'Other'),
  indent: constantFrom('', '', ' '),
  items: array(item, { maxLength: 4 }),
  cr: constantFrom('', '', '\r'),
}).map(({ key, indent, items, cr }) => ({ key, indent, items, text: `${indent}- ${key} paths: ${items.join(',')}${cr}` }))

// Constructs whose meaning depends on the machine's libc: a class of equals, an unknown class, a named range end.
const libcArb = constantFrom('[[=a=]]', '[[:nope:]]', '[[.a.]-z]', '[a-[.z.]]', '[!a[.-.]-z]')

/** Whether matching throws the refusal, so that no caller can read it as "this path is not listed". */
function refuses(m: PathsModule, glob: string, path: string): boolean {
  try {
    m.globMatches(glob, path)
    return false
  } catch (error) {
    return error instanceof m.GlobError
  }
}

export function indexProps(m: PathsModule): Record<string, Prop> {
  return {
    escapedSelf: property(pathArb, (p) => m.globMatches(escape(p), p)),
    escapedOnlySelf: property(pairArb, ([p, q]) => p === q || !m.globMatches(escape(p), q)),
    starAll: property(pathArb, (p) => m.globMatches('*', p)),
    // Both forms cover the whole subtree: "*" crosses "/".
    dirStar: property(seg, boolean(), array(seg, { minLength: 1, maxLength: 3 }), pathArb, (d, under, parts, other) => {
      const p = under ? `${d}/${parts.join('/')}` : other
      return ['*', '**'].every((star) => m.globMatches(`${escape(d)}/${star}`, p) === p.startsWith(`${d}/`))
    }),
    // A glob whose answer depends on the machine is refused, wherever the construct stands.
    refusesLibc: property(seg, libcArb, seg, pathArb, (before, libc, after, p) => refuses(m, `${before}${libc}${after}`, p)),
    // pathLists reads exactly the column-0 lines with a known key, each item without backticks or blanks.
    pathLists: property(array(lineArb, { maxLength: 5 }), (lines) => {
      const want: Record<string, string[]> = Object.fromEntries(m.PATH_LIST_KEYS.map((k) => [k, []]))
      for (const l of lines) {
        if (l.indent !== '' || !(m.PATH_LIST_KEYS as readonly string[]).includes(l.key)) continue
        want[l.key]?.push(...l.items.map((i) => i.replace(/`/g, '').trim()).filter((i) => i !== ''))
      }
      return JSON.stringify(m.pathLists(lines.map((l) => l.text).join('\n'))) === JSON.stringify(want)
    }),
    // Not vacuous: each batch of 50 pairs holds one that only case tells apart.
    nonVacuous: property(array(pairArb, { minLength: 50, maxLength: 50 }), (batch) =>
      batch.some(([p, q]) => p !== q && p.toLowerCase() === q.toLowerCase()),
    ),
  }
}
