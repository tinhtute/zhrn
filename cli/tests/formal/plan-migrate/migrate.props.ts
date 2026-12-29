// fast-check properties of `zstack-cli plan migrate` (cli/src/plan/migrate.ts planMigration),
// written against the module so the pass check runs them on the real file and the broken
// check on a mutant of it. Coverage: property, sampled, real code.

import { array, constantFrom, property, record, stringMatching } from 'fast-check'
import { baseFromLog } from '../../../src/plan/baseline'
import { currentProofSet, parseBlock } from '../../../src/plan/block'
import type * as Migrate from '../../../src/plan/migrate'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Migrate, 'planMigration'>

const cmd = stringMatching(/^[a-z][a-z .\/-]{0,20}[a-z]$/)
/** Old five-section plans: 1-3 chained phases, 0-3 baseline lines on one SHA. */
const old = record({
  lane: constantFrom('tiny', 'normal', 'high-risk'),
  checks: array(cmd, { minLength: 1, maxLength: 3 }),
  sha: constantFrom('1'.repeat(40), 'a'.repeat(40)),
  rcs: array(constantFrom(0, 0, 1, 2, 255), { maxLength: 3, size: 'max' }),
})

export function oldText(g: { lane: string; checks: string[]; sha: string; rcs: number[] }): string {
  const phases = g.checks
    .map((c, i) => `- phase_slug: \`p${i}\`\n  status: planned\n  - goal: R | depends_on: ${i === 0 ? 'none' : `p${i - 1}`}\n  - phase check: \`${c}\`\n`)
    .join('')
  const log = g.rcs.map((rc) => `- baseline: ${g.sha} bash a.sh rc=${rc}\n`).join('')
  return `---\nstatus: active\nlane: ${g.lane}\n---\n# demo\n\n## Phases and Verification\n\n${phases}\n## Log\n\n${log}\n## Validation\n\n## Current State and Next Action\n\n- next: p0\n`
}

export function migrateProps(m: M): Record<string, Prop> {
  return {
    // The migrated block parses, keeps the old text as its body, gives every phase a p set,
    // and on one baseline SHA takes the same base as baseFromLog (first non-zero rc).
    migrates: property(old, (g) => {
      const text = oldText(g)
      const out = m.planMigration(text)
      const parsed = parseBlock(out.text)
      if (!parsed.ok) return false
      if (out.text.slice(parsed.end) !== text) return false
      if (!parsed.block.phases.every((p) => currentProofSet(parsed.block, p.name) !== null)) return false
      if (g.rcs.length === 0) return parsed.block.base === null
      const want = baseFromLog(text)
      return want.ok && parsed.block.base?.sha === want.sha && parsed.block.base.rc === want.rc
    }),
    // Non-vacuous: some generated logs have a non-zero rc before a zero one.
    nonVacuous: property(array(old, { minLength: 100, maxLength: 100 }), (batch) => batch.some((g) => g.rcs.length > 1 && g.rcs[0] !== 0 && g.rcs.at(-1) === 0)),
  }
}
