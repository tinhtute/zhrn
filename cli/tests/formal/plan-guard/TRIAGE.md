# Triage fragment: cli/src/plan/guard.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/guard.ts` | fits: proofIsTrivial (R7) and raiseLane (R6) are pure and have a reference or monotone contract | fits: the repeat/supersede rule is a small state machine over proof sets and v lines | fits: the same hand model is small enough to check exhaustively |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/guard.ts` | fast-check | real code, sampled 500 runs: R7 sound against a sh evaluator (trivial.fc.ts), R6 monotone and AGENTS.md never exempt (lane.fc.ts), non-vacuous | 0.17s | yes | r7-gap |
| `cli/src/plan/guard.ts` | quint | hand model of repeatRefusal and phaseDone, one phase, one branch, simulated 2000 samples x 10 steps: phaseDone implies the current set was judged | 0.7s | yes | none |
| `cli/src/plan/guard.ts` | tla-ts | hand model (same as quint), exhaustive over hashes {0,1,2}, at most 5 sets and 4 v lines, 1571 states | 0.4s | yes | none |

r7-gap (policy, not a code bug): R7's stated scope (guard.ts:174) is "every segment is
true, :, exit 0, echo or printf", and the code matches it. A proof that cannot fail but runs a
real command is outside R7: `bun test || true`, `true || bun test` and `bun test; true` all give
proofIsTrivial = false, while `sh -c 'false || true'` exits 0. Widening R7 is a policy
decision for the lead. `completeProps` in trivial.props.ts reproduces it (exit 10,
`[violation] complete`); it is not part of the pass check. From cli/:

    bun --bun -e "import * as m from './src/plan/guard'; import { completeProps } from './tests/formal/plan-guard/trivial.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(completeProps(m), 500))"

Model limits: the quint and tla-ts models are hand-written, not extracted, because repeatRefusal is a
closure inside checkBlock. They leave out merge parents and the "committed on some side"
condition (guard.ts:639). Non-vacuity: `quint run --invariant='not(done)'` on repeat.qnt finds a
violation, so phaseDone is reachable. Not covered by any check: entryPhase (guard.ts:783) matches
`/phase (\S+)/` without a word boundary, so an old-shape Log entry "multiphase foo" reads as phase `foo`.
