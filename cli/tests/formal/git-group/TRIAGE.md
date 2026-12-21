# Triage fragment: cli/src/git/group.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/git/group.ts` | fits: groupLines and kindOf are pure over the staged list | none: a stateless classifier with no transitions; a hand model would only restate the glob table | none: no state to explore; the rule is one pure call per stage, which fast-check samples on the real code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/git/group.ts` | fast-check | real code, sampled 200 stages of up to 12 paths: order-free, one sorted line per file, deps by basename, a test follows its staged source, non-vacuous | 0.17s | yes | none |

Observation, not a bug: `test_*.py` matches the whole path, as the shell `case` did, so
`src/test_x.py` is grouped as code even with `src/x.py` absent; only a root-level
`test_x.py` is test-named. group.ts states it is a straight port, so the property follows it.
