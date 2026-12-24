# Triage fragment: cli/src/plan/block.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/block.ts` | fits: parseBlock and serializeBlock are pure, so a canonical block round-trips and both end readers agree; so does one with a contract and answers | none: a line grammar, not a state machine | none: a line grammar, not a state machine |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/block.ts` | fast-check | real code, sampled 300 runs: roundTrip (parse∘serialize, end, blockEnd), newerRefused (versions 2-99 are unsupported), non-vacuous; contract.fc.ts: roundTrip with until, roles and answers, with and without phases, non-vacuous; 3 mutants caught | 2.2s | yes | none |
