// fast-check, broken variants of verbs.ts, each caught on its own by `keepsItsPromises`: every one
// lets a run deploy, record a live yes or close when it may not.
import type * as Verbs from '../../../src/plan/verbs'
import { mainMutants } from '../_lib/mutant'
import { flowProps } from './flow.props'

await mainMutants<typeof Verbs>(
  'src/plan/verbs.ts',
  [
    // A role answers for another.
    ['if (!mayAnswer(contract, asked, by)) {', 'if (false) {'],
    // Deployed for a Goal nobody confirmed, with other code, or after a failed check.
    ["for (const ask of ['goal', 'deploy', 'accept'] as const) if", "for (const ask of ['deploy', 'accept'] as const) if"],
    ['if (changed.length > 0) throw', 'if (false) throw'],
    ["if (live?.answer === 'no') return refuse", 'if (false) return refuse'],
    // A live yes for a version that does not run, from a check that failed, or after an approval was taken back.
    ['if (running !== sha) return refuse', 'if (false) return refuse'],
    ['if (rc === 0) {', 'if (true) {'],
    ["const now = ready()\n      return append(now, await line(now, 'yes'))", "const now = read(sel, ctx)\n      return append(now, await line(now, 'yes'))"],
    // Closed too early: before the live check, or with a phase not judged.
    ['if (problem !== null) return refuse(ctx, REFUSALS.closeEarly(problem, p))', ''],
    ["if (status !== 'done') return refuse", 'if (false) return refuse'],
  ],
  (m) => ({ keepsItsPromises: flowProps(m).keepsItsPromises as ReturnType<typeof flowProps>[string] }),
  1000,
)
