# Estimate, validation and open questions

## Estimate (active time, not wall clock)

Wall clock (6–68h per plan) is mostly time between sessions, and the harness can't shrink that. Measured active time: 53.2h on the main thread + 25.3h of sub-agents.

| Change | Removes | Of main 53.2h |
|---|---|---|
| 7 time-box front end (31% → about 10%) | about 11h | 21% |
| 8 no lead Poll (21.9% of 24.6h execution) | about 5h | 10% |
| 1–4 checks (94 runs, 11h → about 20 × 2 min) | about 10h of sub-agent time, plus the lead's waits on it | — |
| 6 fewer bookkeeping commits | small | <3% |

- **Checks: about 15x.** This holds up: 11h → about 0.7h.
- **End to end, active time: about 2–3x.** Removing about 31% of main-thread time plus most check time doesn't reach 10x.
- **What 10x end to end needs:** more than tuning. A normal-lane plan has to finish in **one session**, not 3–5 sessions over 1–3 days. zhrn-plan-base was about 1h of coding inside 51h of wall clock. Only removing the time between sessions closes that gap. That means fewer owner question rounds (56 asks × about 4 min, plus multi-hour gaps) and no plan for bounded work.

## How to prove it

Treat this as the `hillclimb` playbook. The metric is check minutes per PR and lock-to-close hours per plan, measured with `evals/check-spend/*.py` and git timestamps. Ship change 1 first, because it's the biggest. Then changes 2 and 3. Re-measure after 10 PRs. Keep a change only if the escape rate holds: bugs found after merge per PR stays the same or improves.

## Open questions

- Is change 1 acceptable to the owner? It weakens the "always-review paths mean full review" invariant. The merge gate (risk verdict plus the `owner-reviewed` label) still protects those paths.
- No escape-rate baseline exists today, so a quality regression from fewer reviews would only show up later.
- The kodus numbers come from 30 PRs, with confidence intervals of about ±20 points.

---
[Summary](README.md) · [Baseline](01-baseline.md) · [External evidence](02-external-evidence.md) · [Proposals](03-proposals.md) · [Estimate](04-estimate.md)
