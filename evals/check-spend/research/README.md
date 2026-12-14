# SDLC 10x research: summary

Research on cutting zhrn SDLC time by at least 10x. It builds on the measurements in [`../README.md`](../README.md).

## Result

- **Checks: about 15x faster is reachable** (11h → about 0.7h over 94 real check runs). Four changes get there: pick the lane from what the change does, decide risk with a script first, use a reviewer that sees only the diff, and run one cascade review per PR.
- **End to end: about 2–3x of active time.** That comes from the check changes plus time-boxing intent shaping (31% of time) and removing the lead's poll waits (22% of execution time).
- **10x end to end needs a normal-lane plan to finish in one session.** Today a plan takes 6–68h of wall clock across days. zhrn-plan-base was about 1h of coding inside 51h.

## Key facts

| Fact | Value |
|---|---|
| Completed plans on the high-risk lane | 5 of 5 (4 touched an always-review path) |
| Real check runs / time | 94 / 11.0h; 75% on opus |
| Check runs with no parseable verdict | about 1/3 (the short runs, not ones that hit the turn cap) |
| Verifier context growth | 18k → 118k tokens |
| `docs(plan)` share of commits, last 30 days | 22% |
| Diff-bounded review vs free exploration (OpenCodeReview) | up to 2.17x SEM-F1, 5–15x fewer tokens |

## Top 3 changes

All three shipped in zhrn 0.45.1 (PR #420); #3 is partial: the verifier still runs on opus with `effort: high`.

1. Separate the two meanings of always-review paths: they require a person to approve the merge, but they don't force the full check ([Proposals](03-proposals.md) #1).
2. Use a risk-facts hit as the verdict, with no LLM judge; when the LLM does judge, require a JSON verdict (#2).
3. Give the verifier only the diff, the acceptance output and a required JSON verdict; no free exploration (#3).

## Files

- [01-baseline.md](01-baseline.md): local measurements
- [02-external-evidence.md](02-external-evidence.md): papers, benchmarks and docs, with sources
- [03-proposals.md](03-proposals.md): 8 changes with target files and expected effect
- [04-estimate.md](04-estimate.md): savings math, how to validate, open questions


---
[Summary](README.md) · [Baseline](01-baseline.md) · [External evidence](02-external-evidence.md) · [Proposals](03-proposals.md) · [Estimate](04-estimate.md)
