# Triage fragment: cli/src/plan/contract.ts (run-contract T4)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/plan/contract.ts` | fits: closeProblem is a pure function of the answer lines and of what git says two commits differ in, so it can be checked against R5 and R11 read line by line | none: no state; the order of answers that matters is in verbs.ts and has its own tests |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/contract.ts` | fast-check | real code, sampled 2000 runs over 0 to 8 answers (missing, no, another role, another Goal, another or an unknown commit): closesOnlyApproved agrees with the reference, non-vacuous; 7 mutants caught | 2.2s | yes | none |

The list of changed paths comes from git, through the caller, and is not part of this module: `contract-guard.test.ts` ("refuses a live commit that differs from the approved one
outside the plan") and `stop.test.ts` (R11) hold it against a real repository.
