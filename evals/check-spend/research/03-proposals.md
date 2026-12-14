# Proposals and status

Ordered by time saved per unit of effort. Status as of zhrn 0.45.1 (PR #420): #1 and #2 done; #3 partial (diff-bounded reads, verdict block, report budget; still opus with `effort: high`); #4 partial (verdict reuse by patch-id, extra independent check only on high-risk; no sonnet cascade); #5–#8 not done. The Evidence column points to the numbered findings in [External evidence](02-external-evidence.md), or to the local [Baseline](01-baseline.md).

| # | Change | Where | Expected effect | Evidence |
|---|---|---|---|---|
| 1 | **Stop always-review paths from raising the lane.** They decide whether merging needs a person (the `check-risk.md` verdict), not how deep the check goes. Lane comes from what the change does. | `check.md` § Lane Matrix (R6), `install-git-hooks.sh`, `test-guards.sh` | most plans → `normal` → `gate` mode, no four-area review, same-session judge allowed; removes most final judges | 5/5 plans high-risk |
| 2 | **Short-circuit risk facts** (`zhrn check risk`, formerly `risk-facts.sh`). Any hit means needs-review right away, with no LLM. Use an LLM only when there's no hit, and require a JSON verdict. | `check-risk.md` § Judge, `ship.md` § Land step 2 | every run with a hit (not counted yet, likely most, given 4/5 plans touch always-review paths) → a script run; the JSON schema fixes the no-verdict runs | 1, 4 |
| 3 | **Diff-bounded verifier.** Brief = diff + acceptance output + a required JSON verdict; no open repository exploration; `effort: medium`, `omitClaudeMd: true`. Lower `maxTurns` only after the brief is diff-only, because the verdict schema fixes missing verdicts, not the cap. | `agents/verifier.md`, `work-swarm.md` brief | 7.5 → about 1–2 min per run; 5–15x fewer tokens | 1, 6 |
| 4 | **One review per PR, as a cascade.** Sonnet scouts the diff; opus confirms only the flagged findings, or does the final review for high-risk work. Drop per-wave reviews. | `work-swarm.md` step 4 (verify), `models.json` | about 4 → 1 LLM pass per change; fewer opus runs | 2, 3, 5 |
| 5 | **Prefer an executable test over another reviewer.** A finding must come with a failing test, or it isn't blocking. | `check-review.md` | fewer fix rounds on false positives | 3 |
| 6 | **Batch plan bookkeeping.** One plan commit per phase, not one per event; no plan for work in a single session. | `work-full.md` step 6, `handoff` | fewer than half of the 22% bookkeeping commits | local |
| 7 | **Time-box the front end.** Use wayfinder only for decisions that span sessions; grill asks at most one batch of 4 questions; lock in the same session. | `feature.md` step 1, `grill.md` | 31% → about 10% of time | local |
| 8 | **Don't make the lead wait.** Run checks in the background while the next wave works. | `work-swarm.md` § spawn | removes most of the 22% `Poll` time | local |

---
[Summary](README.md) · [Baseline](01-baseline.md) · [External evidence](02-external-evidence.md) · [Proposals](03-proposals.md) · [Estimate](04-estimate.md)
