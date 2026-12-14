# Baseline: where the time goes (local evidence)

Measured from 32 sessions with the scripts in [`../`](../README.md) and from git history.

- **Every plan is high-risk.** All 5 completed plans have `lane: high-risk`. 4 of the 5 touched an always-review path, and the Lane Matrix rule raises those to high-risk. Commit-message grep finds 1–6 such files per plan. The fifth plan, swarm-teamwork-upstream-sync, touched none but was still declared high-risk when the plan was written. So two things inflate the lane: the always-review rule, and choosing high-risk by default at plan time. Every plan pays for the `full` check mode, a complete four-area review, an independent judge and integration proof.
- **Plans take days and make many commits.** Lock to close, with plan-file commits: swarm-teamwork-upstream-sync 68h (40), zhrn-plan-base 51h (14), teamwork-runtime-pi 34h (15), teamwork-judge-provenance 29h (7), zhrn-plan-state 6h (14). Over the last 30 days, 22% of commits were `docs(plan)` bookkeeping.
- **The verifier agent is configured for depth.** It runs on opus with `effort: high` and `maxTurns: 30`, and it explores freely. 267 review-like sub-agent runs used the `verifier` agent type (eval runs included). Its context grows from 18k to 118k tokens. The turn counts here are transcript lines, which run higher than the turns `maxTurns` limits. About a third of runs end with no parseable verdict. Those are the *short* runs (median 17.5 lines vs 36 for approve), so they aren't hitting the turn cap. The cause is the output format, not running out of turns.
- **Risk judging is mostly mechanical, but always uses an LLM.** `risk-facts.sh` (now `zhrn check risk`) decides most cases, yet § Judge always starts an LLM sub-agent (30 runs, 18 with no verdict).
- **Time goes to the ends of the workflow.** Intent shaping takes 31% of time. During execution, the lead spends 22% of its time in `Poll` and 34% thinking. Asking the owner cost 56 × about 4 min.

---
[Summary](README.md) · [Baseline](01-baseline.md) · [External evidence](02-external-evidence.md) · [Proposals](03-proposals.md) · [Estimate](04-estimate.md)
