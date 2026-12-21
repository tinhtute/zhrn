# Triage fragment: cli/src/plan/guard.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/guard.ts` | fits: proofIsTrivial (R7) and raiseLane (R6) are pure and have a reference or monotone contract | fits: the repeat/supersede rule is a small state machine over proof sets and v lines | fits: the same hand model is small enough to check exhaustively |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/guard.ts` | fast-check | real code, sampled 500 runs: R7 sound and complete against a sh evaluator (trivial.fc.ts), R6 monotone and AGENTS.md never exempt (lane.fc.ts), non-vacuous | 0.17s | yes | r7-gap (fixed) |
| `cli/src/plan/guard.ts` | quint | hand model of repeatRefusal and phaseDone, one phase, one branch, simulated 2000 samples x 10 steps: phaseDone implies the current set was judged | 0.7s | yes | none |
| `cli/src/plan/guard.ts` | tla-ts | hand model (same as quint), exhaustive over hashes {0,1,2}, at most 5 sets and 4 v lines, 1571 states | 0.4s | yes | none |

r7-gap (fixed in plan pilot-fixes, phase guard): R7 covered only proofs whose every segment is
true, :, exit 0, echo or printf, so a proof that cannot fail but runs a real command
(`bun test || true`, `true || bun test`, `bun test; true`) passed. proofIsTrivial now also
evaluates a plain &&/||/; list and refuses it when its exit status is always 0. The check:
the `complete` property is in trivialProps, so trivial.fc.ts (the pass check) runs it.
`completeProps` still reproduces the gap against e933d35f (exit 10, `[violation] complete`); now it exits 0. From cli/:

    bun --bun -e "import * as m from './src/plan/guard'; import { completeProps } from './tests/formal/plan-guard/trivial.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(completeProps(m), 500))"

Model limits: the quint and tla-ts models are hand-written, not extracted, because repeatRefusal is a
closure inside checkBlock. They leave out merge parents and the "committed on some side"
condition (guard.ts, repeatRefusal). Non-vacuity: `quint run --invariant='not(done)'` on repeat.qnt finds a
violation, so phaseDone is reachable. entryPhase (fixed in plan pilot-fixes): it matched
`/phase (\S+)/` without a boundary, so an old-shape Log entry "multiphase foo" read as phase `foo`.
It now needs a boundary before `phase`. The checks: guard.test.ts "entryPhase" and the
test-plan-guard.sh case "entryPhase: an old-shape entry for multiphase names no phase".
