// fast-check properties of the pre-rename migration (cli/src/installer/legacy.ts):
// migrateAgentsText swaps only the legacy markers, byte for byte around them, and is
// idempotent; migrateGitignore leaves no legacy ownership row and keeps every other line.
// Coverage: property, sampled, real code (in memory; the ledger is the real OwnershipLedger).

import { array, constantFrom, oneof, property, record, subarray } from 'fast-check'
import type * as Legacy from '../../../src/installer/legacy'
import { OwnershipLedger } from '../../../src/installer/ownership'
import type { Prop } from '../_lib/fc'

type LegacyModule = Pick<typeof Legacy, 'migrateAgentsText' | 'migrateGitignore'>

const OLD_BEGIN = '<!-- ZHARNESS:BEGIN -->'
const OLD_END = '<!-- ZHARNESS:END -->'
const NEW_BEGIN = '<!-- ZHRN:BEGIN -->'
const NEW_END = '<!-- ZHRN:END -->'
const OLD_LINES = ['# zharness v0.15 managed set', '/.zharness/']
const NEW_LINES = ['# zhrn managed set', '/.zhrn/']

// Fragments that look like markers but never form one.
const chunk = array(constantFrom('x', ' ', '\n', '<!-- ', ' -->', 'ZHARNESS', 'ZHRN', ':END'), { maxLength: 5 }).map((p) => p.join(''))

const origin = constantFrom('created_by_installer', 'preexisting')

export function migrateProps(m: LegacyModule): Record<string, Prop> {
  return {
    // pre + legacy block + post becomes pre + new block + post, with the block's inside untouched.
    swapsMarkers: property(chunk, chunk, chunk, (pre, inner, post) => {
      const legacyBlock = `${OLD_BEGIN}${inner}${OLD_END}`
      const out = m.migrateAgentsText(`${pre}${legacyBlock}${post}`)
      return out.text === `${pre}${NEW_BEGIN}${inner}${NEW_END}${post}` && out.legacyBlock === legacyBlock
    }),
    idempotent: property(chunk, oneof(constantFrom(OLD_BEGIN, OLD_END, NEW_BEGIN, NEW_END), chunk), chunk, (a, b, c) => {
      const once = m.migrateAgentsText(`${a}${b}${c}${OLD_END}`).text
      return m.migrateAgentsText(once).text === once
    }),
    // No legacy row survives; every line that is neither legacy nor new keeps its order.
    gitignore: property(
      array(oneof(constantFrom(...OLD_LINES, ...NEW_LINES), constantFrom('node_modules', 'dist', '')), { maxLength: 6 }),
      record({ rows: subarray(OLD_LINES), origin }),
      (lines, seed) => {
        const ledger = OwnershipLedger.empty()
        for (const line of seed.rows) ledger.set('gitignore', line, seed.origin)
        const out = m.migrateGitignore(lines.join('\n'), ledger)
        if (out === undefined) return false
        const others = (rows: string[]) => rows.filter((l) => !OLD_LINES.includes(l) && !NEW_LINES.includes(l))
        const noLegacyRow = OLD_LINES.every((l) => !ledger.has('gitignore', l))
        const touched = OLD_LINES.map((l, i) => [l, NEW_LINES[i] as string] as const).filter(([l]) => lines.includes(l) || seed.rows.includes(l))
        return noLegacyRow && touched.every(([, n]) => ledger.has('gitignore', n)) && others(out.split('\n')).join('\n') === others(lines).join('\n')
      }),
    // Not vacuous: a created legacy marker line is renamed in place.
    nonVacuous: property(constantFrom(0), () => {
      const ledger = OwnershipLedger.empty()
      ledger.set('gitignore', OLD_LINES[0] as string, 'created_by_installer')
      return m.migrateGitignore(`a\n${OLD_LINES[0]}\nb`, ledger) === `a\n${NEW_LINES[0]}\nb`
    }),
  }
}
