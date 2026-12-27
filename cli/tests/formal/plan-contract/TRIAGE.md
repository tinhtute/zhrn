# Triage fragment: cli/src/plan/contract.ts (run-contract T4)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/plan/contract.ts` | fits: closeProblem is a pure function of the answer lines and of what git says two commits differ in, so it can be checked against R5 and R11 read line by line | fits: with the answer rules of model.ts it decides every step of a run until live, and those extract as pure functions |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/contract.ts` | fast-check | real code, sampled 2000 runs over 0 to 10 answers (missing, no, another role, another Goal, another or an unknown commit, a deploy or a deploy yes after the live line) and two phases judged on the same, another or an unknown commit: closesOnlyApproved agrees with the reference, non-vacuous; 10 mutants caught | 2.2s | yes | none |
| `cli/src/plan/contract.ts` | tla-ts | run-flow/flow.tlats: extracted real rules inside hand-written verbs, contractHash and proofSetHash without sha256, exhaustive over one phase, one Goal edit and three commits, 7859 states: only approved code of a judged plan is deployed, once per deploy yes and never after a failed check, no close before a live check passed after that yes or without a gate, nor of code nobody judged | 25s | yes | redeploy-unchecked (fixed) |

The list of changed paths comes from git, through the caller, and is not part of this module: `contract-guard.test.ts` ("refuses a live commit that differs from the approved one
outside the plan") and `stop.test.ts` (R11) hold it against a real repository.
