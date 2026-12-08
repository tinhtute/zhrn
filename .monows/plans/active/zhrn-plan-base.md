---
status: active
lane: high-risk
---
# Let zhrn plan write base for a base-less plan from its Log baselines

## Goal
- outcome: an active plan whose block has no `base:` line gets one through `zhrn plan base`, derived from the plan's own `## Log` `baseline:` lines and recorded with a Log decision line, so the plan can be gated without hand-editing the block; locked plans get their block from `zhrn plan new`, so the gap does not recur
- success_signal: (1) in a scratch clone of `plan/swarm-teamwork-upstream-sync` at 4b4d39e, the dev binary built from this branch runs `zhrn plan base` → `base: 19352c5879245dffe905b540e2a97f63cd5f22b8 rc=1` plus one Log line, `zhrn plan guard --staged` exits 0 on that change, and after `zhrn plan unblock sync` the command `zhrn plan gate sync --verdict APPROVE_WITH_REQUESTS --mode full --judge independent --judge-model claude-opus-5-5 --sha 3e036d6adfc6c2ada3144e4c1a5982ca3c002645` exits 0; (2) `cd cli && bun test` and the plan guard and merge scripts pass
- actors: the owner (therealtinhtute); coding agents that run brainstorm lock, to-plan, work and check; plans whose block was written by hand before this change (swarm-teamwork-upstream-sync)
- authority: owner decisions 2026-12-08 through the question tool (base source: Log baseline lines; scope: base only; audit: an automatic Log decision line; lock flow: to-plan runs `zhrn plan new`); swarm-teamwork-upstream-sync Log 2026-12-08 blocked and decision entries (commit 4b4d39e); cli/src/plan/migrate.ts:17 (Log baseline → base); cli/src/plan/guard.ts:276 and :317, cli/src/plan/verbs.ts:534, cli/src/plan/refuse.ts:110 (base writers and readers); the Lead chose the verb name `base` and the first-SHA rule (a later phase's baseline must not move a base already written, so `--range` over several commits stays stable)
- requirements:
  - R1: `zhrn plan base [--plan <slug>]` writes `base: <sha40> rc=<n>` into a block that has none: the SHA of the first `## Log` line matching `baseline: <sha40> … rc=<n>`, with the first non-zero rc among the lines naming that SHA, else 0 | acceptance: `cd cli && bun test tests/unit/plan/base.test.ts` | source: owner Q1, migrate.ts:17
  - R2: `zhrn plan base` exits 1 with a `next:` and writes nothing when the block already has a base, when the Log has no baseline line, when the derived rc is above 255, or when the plan is closed | acceptance: `cd cli && bun test tests/unit/plan/base.test.ts` | source: owner Q1
  - R3: in the same atomic write, `zhrn plan base` appends one `## Log` line `- <UTC> — plan — decision — base: none → <sha40> rc=<n> from <k> Log baseline line(s) (zhrn plan base)` | acceptance: `cd cli && bun test tests/unit/plan/base.test.ts` | source: owner Q3
  - R4: the guard (staged, range and merge commits) accepts a base change only from none to the value R1 derives from the plan text it checks, with the R3 Log line present; every other base change is refused as before | acceptance: `cd cli && bun test tests/unit/plan && bash scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --range` | source: owner Q1, guard.ts:276
  - R5: the plan merge driver keeps a base that one side added from none | acceptance: `bash scripts/ci/test-plan-merge.sh` | source: merge.ts:79
  - R6: the missing-base refusals of `gate` (refuse.ts:110) and of the guard (guard.ts:318) name `zhrn plan base` as `next:` | acceptance: `cd cli && bun test tests/unit/plan` | source: owner Q1
  - R7: the to-plan Write step and brainstorm-lock's normal-lane lock create the block with `zhrn plan new <slug> --lane … --phase … --classes … --proof …` on the block-less locked plan and say never to write the block by hand | acceptance: `grep -q "zhrn plan new" skills/stages/to-plan/references/to-plan.md && grep -q "zhrn plan new" skills/stages/brainstorm/references/brainstorm-lock.md && grep -qi "never write the block by hand" skills/stages/to-plan/references/to-plan.md && (cd cli && bun test)` | source: owner Q4
  - R8: the stated contract names the new writer: AGENTS.md:89 (a verb may also append one Log decision line), cli/docs/CONTRACT.md:37, the `zhrn plan` usage text, block.ts:14 and the WORKFLOW.md mirror where it lists plan verbs | acceptance: `grep -q "zhrn plan base" AGENTS.md && grep -q "base" cli/docs/CONTRACT.md && (cd cli && bun run src/cli.ts plan 2>&1 | grep -q "^  base") && (cd cli && bun test)` | source: AGENTS.md:89
  - R9: success_signal (1) passes and its output is quoted in `## Validation` | acceptance: `grep -q "base: 19352c5879245dffe905b540e2a97f63cd5f22b8 rc=1" .monows/plans/active/zhrn-plan-base.md` | source: Log 2026-12-08 swarm-teamwork-upstream-sync
  - R10: the CI gates pass on the final tree | acceptance: `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-guards.sh && bash scripts/ci/test-plan-invariants.sh` | source: AGENTS.md Gate Commands
- non-goals:
  - NG1: no new block record kind; `zhrn-plan: 1` stays as it is (owner Q3)
  - NG2: no base from running the proofs on HEAD for a plan that already has a block (owner Q1)
  - NG3: no verb writes phase, after, lane, the status frontmatter or Current State (owner Q2)
  - NG4: `zhrn plan migrate` on a block-less plan behaves as before
  - NG5: no backfill of plans under completed/

## Phases and Verification
- approach: not-planned

## Log

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: none
- exact_next_action: to-plan
