// fast-check, broken variants of verbs.ts, each caught on its own by `keepsItsPromises`: every one
// lets a run deploy, record a live yes or close when it may not, or says that it may.
// The rule in contract.ts that a live yes comes after the last deploy yes: plan-contract/close_broken.fc.ts.
import type * as Verbs from '../../../src/plan/verbs'
import { mainMutants } from '../_lib/mutant'
import { flowProps } from './flow.props'

await mainMutants<typeof Verbs>(
  'src/plan/verbs.ts',
  [
    // A role answers for another.
    ['if (!mayAnswer(contract, asked, by)) {', 'if (false) {'],
    // Deployed for a Goal nobody confirmed, or with other code.
    ["for (const ask of ['goal', 'deploy', 'accept'] as const) if", "for (const ask of ['deploy', 'accept'] as const) if"],
    ['if (changed.length > 0) throw', 'if (false) throw'],
    // Deployed with code nobody judged, though both people approved it.
    ['if (unjudged.paths.length > 0) throw', 'if (false) throw'],
    // After a failed check, deployed or checked again until it passes.
    ["if (used?.answer === 'no') throw", 'if (false) throw'],
    // One deploy yes for a second deploy, or a deploy that leaves no line.
    ['if (used !== null) throw', 'if (false) throw'],
    ["return append(now, answerLine(now.block, 'deploying', 'yes', 'agent', await commitId(now, deps, 'may-deploy', sha), hashNow(now)))", 'return EXIT.OK'],
    // The same when another session changed the plan while the version was read.
    ['refuseUsed(now)', ''],
    ["const now = ready()\n    refuseUsed(now)", "const now = read(sel, ctx)\n    refuseUsed(now)"],
    // Deployed and checked with a phase not judged.
    ['refuseUnjudged(plan)\n  for (const ask', 'for (const ask'],
    // Called approved and running before anyone is asked.
    ["const plan = ready()\n  const onto", "if (flags.has('--version-cmd')) return ALREADY_RUNNING\n  const plan = ready()\n  const onto"],
    // A recheck that crashes leaves the old live yes standing.
    ["return again ? append(now, await line(now, 'no')) : EXIT.OK", 'return EXIT.OK'],
    // A live yes for a version that does not run, from a check that failed, or after an approval was taken back.
    ['if (running !== sha) return refuse', 'if (false) return refuse'],
    ['if (rc === 0 && !moved) {', 'if (!moved) {'],
    ["const now = ready()\n      if (turns", "const now = read(sel, ctx)\n      if (turns"],
    // A live yes when another version runs by the end of the check, or when a deploy answer came in meanwhile.
    ['if (rc === 0 && !moved) {', 'if (rc === 0) {'],
    ['if (turns(now) !== begun) return', 'if (false) return'],
    // Closed too early: before the live check, or with a phase not judged.
    ['if (problem !== null) return refuse(ctx, REFUSALS.closeEarly(problem, p))', ''],
    ["if (status !== 'done') throw", 'if (false) throw'],
  ],
  (m) => ({ keepsItsPromises: flowProps(m).keepsItsPromises as ReturnType<typeof flowProps>[string] }),
  1000,
)
