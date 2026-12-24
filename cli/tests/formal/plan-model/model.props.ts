// fast-check properties of the plan reader (cli/src/plan/model.ts), written against
// the module so the pass check runs them on the real file and the broken check on
// a mutant of it. Coverage: property, sampled, real code.

import { array, constantFrom, property, stringMatching } from 'fast-check'
import type * as ModelModule from '../../../src/plan/model'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof ModelModule, 'readBody' | 'readPlan'>

const HEAD = '---\nzhrn-plan: 1\nlane: tiny\nphase: a\n---\n'
const word = stringMatching(/^[a-z]{1,4}$/)
const line = constantFrom('## Log', '## Validation', '## Log ', '## Other', '- ', '  - verdict: ', '  ', '').chain((lead) => word.map((w) => (lead.startsWith('#') || lead === '' ? lead : lead + w)))
const body = array(line, { minLength: 8, maxLength: 24 }).map((lines) => lines.join('\n'))

export function modelProps(m: M): Record<string, Prop> {
  return {
    // Each `- ` line under an exact heading is one entry, found in the file at its own line number.
    entriesMatchLines: property(body, (text) => {
      const read = m.readPlan(HEAD + text)
      if (!read.ok) return false
      const lines = (HEAD + text).split('\n')
      const want = { log: [] as number[], validation: [] as number[] }
      let into: number[] | null = null
      for (const [i, l] of lines.entries()) {
        if (l.startsWith('## ')) into = l === '## Log' ? want.log : l === '## Validation' ? want.validation : null
        else if (into !== null && l.startsWith('- ')) into.push(i + 1)
      }
      const got = { log: read.plan.log(), validation: read.plan.validation() }
      return (['log', 'validation'] as const).every((s) => got[s].length === want[s].length && got[s].every((e, i) => e.line === want[s][i] && lines.slice(e.line - 1).join('\n').startsWith(e.raw)))
    }),
    // Non-vacuous: the generator reaches entries of both sections.
    nonVacuous: property(array(body, { minLength: 50, maxLength: 50 }), (batch) => batch.some((t) => m.readBody(t, 0).log().length > 0) && batch.some((t) => m.readBody(t, 0).validation().length > 0)),
  }
}
