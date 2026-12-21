// fast-check properties of the Log helpers in cli/src/plan/baseline.ts, written against
// the module so the pass check runs them on the real file and the broken check on a
// mutant of it. Coverage: property, sampled, real code.

import { array, constantFrom, property } from 'fast-check'
import type * as Baseline from '../../../src/plan/baseline'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Baseline, 'appendToLog'>

const ENTRY = '- ENTRY'
const other = array(constantFrom('## Other', '- a', '', 'text', '### sub'), { maxLength: 4 })
/** Plans with exactly one `## Log` section; other headings and lines around it. */
const plans = array(constantFrom('- a', '', 'text', '### sub'), { maxLength: 4 }).chain((log) =>
  other.chain((before) => other.map((after) => ({ before, log, after }))),
)

export function baselineProps(m: M): Record<string, Prop> {
  return {
    // With one Log section, the entry lands once, inside it, and no other non-blank line changes.
    exactlyOnce: property(plans, ({ before, log, after }) => {
      const text = [...before, '## Log', ...log, ...after].join('\n') + '\n'
      const out = m.appendToLog(text, ENTRY + '\n').split('\n')
      const at = out.indexOf(ENTRY)
      const nonBlank = (ls: string[]): string[] => ls.filter((l) => l.trim() !== '' && l !== ENTRY)
      return (
        out.filter((l) => l === ENTRY).length === 1 &&
        at > out.indexOf('## Log') &&
        !out.slice(out.indexOf('## Log') + 1, at).some((l) => l.startsWith('## ')) &&
        JSON.stringify(nonBlank(out)) === JSON.stringify(nonBlank(text.split('\n')))
      )
    }),
    // Non-vacuous: the generator reaches a Log that ends the file and one followed by a heading.
    nonVacuous: property(array(plans, { minLength: 50, maxLength: 50 }), (batch) =>
      batch.some((p) => !p.after.some((l) => l.startsWith('## '))) && batch.some((p) => p.after.some((l) => l.startsWith('## '))),
    ),
  }
}

/** Not part of the pass check (see the report): with two `## Log` sections the entry lands in both. */
export function twoLogsProps(m: M): Record<string, Prop> {
  return {
    firstLogOnly: property(other, (mid) => {
      const text = ['## Log', '- a', ...mid, '## Log', '- b'].join('\n') + '\n'
      return m.appendToLog(text, ENTRY + '\n').split('\n').filter((l) => l === ENTRY).length === 1
    }),
  }
}
