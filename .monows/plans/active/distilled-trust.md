---
zhrn-plan: 1
lane: high-risk
base: 55d7033d0fc4642bd21fc968f91a9486cfeef838 rc=1
phase: layers
phase: trm
after: trm layers
phase: caps
after: caps trm
p: layers 1 output,unit,integration	bash scripts/ci/test-guards.sh	grep -c "^[0-9]\." skills/stages/retro/references/encoding-invariants.md	bash scripts/ci/validate-skills.sh
p: trm 1 output,unit,integration	grep -c "^### L[1-5]" skills/stages/work/references/work-swarm.md	grep -qi degrade skills/stages/check/references/check-risk.md	bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
p: caps 1 output,unit,integration	grep -qi "feature map" skills/stages/check/references/check-exercise.md	grep -qi "three concurrent" skills/stages/work/references/work-swarm.md	bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
p: caps 2 output,unit,integration	grep -qi "feature map" skills/stages/check/references/check-exercise.md	grep -qi "five concurrent" skills/stages/work/references/work-swarm.md	bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
v: layers 1 APPROVE_WITH_REQUESTS full independent claude-fable-5-2 56a280893ec0517c768eb03e20858f920ba5dd2b 4a595ad54400
v: trm 1 APPROVED full independent claude-fable-5-2 56a280893ec0517c768eb03e20858f920ba5dd2b 62afaba7f714
v: caps 1 APPROVED full independent claude-fable-5-2 56a280893ec0517c768eb03e20858f920ba5dd2b 171dbae9d7a6
v: layers 2 APPROVE_WITH_REQUESTS full independent claude-fable-5-2 1d4cf58cb88d972a9ed8abebac4698805d3ebfe7 4a595ad54400
v: layers 3 APPROVE_WITH_REQUESTS full independent claude-fable-5-2 05b75d9f9f45a2cee679c90e49c4c4bbd0b319cf 4a595ad54400
---
---
status: active
lane: high-risk
---
# Autonomy ladder: how much an agent may decide, and what drops the level

## Goal
- outcome: zhrn states one autonomy ladder and one degradation rule — where a rule gets encoded (seven layers, text last), how much a task's maturity buys (three TRM settings), when a wave may run parallel, and what fails a level back down — and no agent can raise its own level, lane or tool list
- success_signal: (1) `skills/stages/retro/references/encoding-invariants.md` lists the seven layers in investment order and says a rule climbs from text to code, never the reverse, with one worked example from this repository; (2) `skills/stages/work/references/work-swarm.md` states the five-level trust ladder as entry conditions (each level names the evidence the previous one left behind) and one degradation rule per level; (3) `skills/stages/work/references/work-bounded.md` and `work-full.md` choose brief depth from TRM, and a low-TRM task cannot request the high-TRM setting on its own; (4) `bash scripts/ci/test-guards.sh` passes and carries a fixture where an agent-authored change lowers a plan's lane or widens a path list and is refused; (5) `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` pass
- actors: the owner (owns lane and path lists); the coordinator and sub-lead that choose parallelism; workers; the check stage that refuses a self-raised level
- authority: `.monows/research/poteto-distilled/analysis.md` §1.3 (the seven layers and the five levels are **not** pstack text; they are the distilled skill's own synthesis with no cited source, so they enter zhrn as our own words, not as an upstream claim); `DeaglePC/poteto-distilled` `references/harness-and-management.md` lines 3-37 read as a proposal only; `skills/stages/retro/references/encoding-invariants.md` as shipped at `cli/v0.46.3`; `skills/stages/check/references/check-risk.md` (lane and path lists); `AGENTS.md` Unattended Shipping; owner brief 2026-12-17 (P1 trust)
- requirements:
  - R1: `encoding-invariants.md` lists the seven layers in investment order — codebase shape, static analysis, tests, formal methods, runtime harness, feedback loop, agent text — and states that text is the last layer, with a rule that arrives as advice twice and still is not enforced by a script being treated as a defect | acceptance: `grep -c '^[0-9]\\.' skills/stages/retro/references/encoding-invariants.md` | source: Q1
  - R2: the same file names one worked example from this repository per layer, or says "none yet" for a layer, so the list is auditable rather than aspirational | acceptance: `grep -qi 'none yet' skills/stages/retro/references/encoding-invariants.md` | source: Q1
  - R3: `work-swarm.md` states entry conditions for five levels — one agent, one to three agents, continuous cleanup, parallel or unattended, an always-on team — and each level names the artifact the previous level must have produced before it opens | acceptance: `grep -c '^### L[1-5]' skills/stages/work/references/work-swarm.md` | source: Q2
  - R4: each level has one degradation trigger, and a failed gate drops the run one level for the rest of the phase instead of retrying at the same level | acceptance: `grep -qi 'degrade' skills/stages/work/references/work-swarm.md && grep -qi 'degrade' skills/stages/check/references/check-risk.md` | source: Q3
  - R5: `work-bounded.md` and `work-full.md` pick brief depth from TRM — low: one task, one surface, check after each step; medium: wave with a verifier; high: unattended with a stop predicate — and a plan records the chosen setting in its `## Log`, not in a new field | acceptance: `grep -qi 'TRM' skills/stages/work/references/work-bounded.md && grep -qi 'TRM' skills/stages/work/references/work-full.md` | source: Q4
  - R6: no agent may raise its own level, lower its plan's lane, or add a path to `Review-exempt paths:`; a staged change that does either without an owner approval line in the plan's `## Log` is refused by the guard, with a fixture proving the refusal | acceptance: `bash scripts/ci/test-guards.sh` | source: Q5
  - R7: `skills/stages/check/references/check-exercise.md` requires a runtime change's exercise to cite the feature-map entry it proves, so a status claim cannot skip the map | acceptance: `grep -qi 'feature map' skills/stages/check/references/check-exercise.md` | source: Q6
  - R8: parallel width is bounded in one place: at most five concurrent writers per wave, one worktree each, and the coordinator is the only committer — stated in `work-swarm.md` and pointed at from `skills/poteto/playbooks/teamwork.md` rather than restated | acceptance: `grep -qi 'five concurrent' skills/stages/work/references/work-swarm.md && grep -qi 'work-swarm' skills/poteto/playbooks/teamwork.md` | source: Q7
- non-goals:
  - NG1: no runtime enforcement in the CLI beyond the existing plan guard; the ladder is text plus guard fixtures
  - NG2: no new `## Log` field, no state file, no task database
  - NG3: no automatic lane change by an agent in either direction; only the owner's Log line moves a lane down
  - NG4: no formal-methods requirement; the layer is named with "none yet" where the repository has nothing
  - NG5: no change to `agents/*` spawn depth (already three levels via `sub-lead`) and none to `models.json`

## Map
- Q1: Do the seven layers enter as an upstream claim (they are attributed to Lauren Tan) or as our own text? | type: grill | by: brief | blocked_by: none | status: decided → our own words with no upstream attribution: `gh search code 'trust ladder' --repo cursor/plugins` returns nothing and no pstack guide page carries the seven layers, so citing pstack would be a false provenance | evidence: analysis.md §1.3
- Q2: Where does the trust ladder live — a new reference, or inside `work-swarm.md`? | type: grill | by: brief | blocked_by: none | status: decided → `work-swarm.md`, the file that already decides when a wave may run, so one file owns the answer | evidence: skills/stages/work/references/work-swarm.md
- Q3: What degrades a level? | type: grill | by: brief | blocked_by: none | status: decided → a failed gate or a `stop_if` hit drops one level for the phase and is logged; never a silent retry at the same level | evidence: work-full.md stop_if; check-risk.md verdicts
- Q4: Is TRM a new field or a reading of existing evidence? | type: grill | by: brief | blocked_by: none | status: decided → a reading: tests exist, the harness reproduces, the gate is green; the plan's `## Log` names the setting, no new frontmatter | evidence: PROJECT.md "no task database"; brainstorm-lock.md skeleton
- Q5: How is "no self-granted permission" enforced without a new subsystem? | type: grill | by: brief | blocked_by: none | status: decided → the existing plan guard plus one fixture: a diff that lowers `lane:` or adds a `Review-exempt paths:` entry must carry an owner approval line in `## Log` | evidence: guard.ts lane rules; AGENTS.md Unattended Shipping
- Q6: Does the feature map become a requirement for every runtime change? | type: grill | by: brief | blocked_by: none | status: decided → only where one exists: the exercise cites the entry it proves, and its absence is reported rather than invented | evidence: skills/tools/create-verify/references/feature-map.md
- Q7: Is three concurrent writers a real ceiling or an arbitrary number? | type: grill | by: HITL | blocked_by: none | status: decided → the ceiling is five concurrent writers per wave, the owner's number; R8, T6 and the `caps` proof say five | evidence: user 2026-12-18

## Phases and Verification
- approach: three phases. `layers` encodes where rules live and ships the guard fixture for the no-self-grant rule; `trm` writes the trust ladder, the TRM reading and the degradation triggers into the work and check references; `caps` bounds parallel width, points `teamwork.md` at it and requires the feature-map citation in an exercise. Rejected: a new `autonomy.md` reference (a fourth copy of rules the stage files already own) and a CLI check for lane changes (the plan guard already sees the diff).
- constraints: branch `docs/poteto-distilled-plans` off `55d7033d`; `skills/poteto/**`, `skills/stages/check/**`, `AGENTS.md` and `scripts/ci/**` are always-review paths; every reference edit is followed by `cd cli && bun test`; `AGENTS.md` path lists are owner-owned and this plan never edits them; no new state
- risks: the ladder becomes a fourth overlapping list of "when to parallelise" → R3 and R8 put it in `work-swarm.md` and `teamwork.md` points at it; a guard fixture that reads `lane:` may reject an honest high-risk raise → the fixture refuses a **lowering** and a **path-list widening**, never a raise; TRM may become an excuse for less checking → R5 ties the setting to evidence and the gate stays lane-driven
- recovery: `git revert` the phase; the guard fixture is additive; no plan under `completed/` is touched
- seams: `scripts/ci/test-guards.sh` (existing fixture harness), `cli/src/plan/guard.ts` lane and path rules (read, not edited), `skills/stages/retro/references/encoding-invariants.md`, `work-swarm.md`, `work.md`, `check-risk.md`, `check-exercise.md`
- phase_slug: `layers`
  status: checked
  - goal: R1, R2, R6 | depends_on: none
  - surfaces: `skills/stages/retro/references/encoding-invariants.md`, `scripts/ci/test-guards.sh`, `scripts/ci/fixtures/**` (one new fixture) | avoided: `cli/src/plan/guard.ts` unless the fixture shows the rule is absent, `AGENTS.md`
  - escalate_when: the fixture needs a guard change in `cli/src/plan/guard.ts`, which turns this into a separate high-risk change
  - wave 1:
    - T1 seven layers: rewrite the head of `encoding-invariants.md` as the seven layers in investment order with the climb rule and one worked example or "none yet" per layer (owner: engineer, writes that file only) — output: seven numbered layers, one example each — check: `grep -c '^[0-9]\\.' skills/stages/retro/references/encoding-invariants.md` — stop_if: an existing layer description contradicts the ordering and the owner must choose
    - T2 self-grant fixture: a staged fixture that lowers `lane:` and one that adds a `Review-exempt paths:` line without an owner Log line, both expected refused (owner: engineer, writes `scripts/ci/test-guards.sh` and `scripts/ci/fixtures/**` only) — output: both refusals pass as expected — check: `bash scripts/ci/test-guards.sh` — stop_if: escalate_when fires
  - phase check: `bash scripts/ci/test-guards.sh && bash scripts/ci/validate-skills.sh`
- phase_slug: `trm`
  status: checked
  - goal: R3, R4, R5 | depends_on: layers
  - surfaces: `skills/stages/work/references/{work-swarm.md,work-bounded.md,work-full.md,work.md}`, `skills/stages/check/references/check-risk.md` | avoided: `skills/poteto/**`, `AGENTS.md`
  - escalate_when: the ladder's entry conditions cannot be stated without a number the owner has to choose (width, wave size)
  - wave 1:
    - T3 ladder: five levels with entry conditions and the artifact the previous level leaves behind (owner: engineer, writes `work-swarm.md` only) — output: five `### L<n>` sections — check: `grep -c '^### L[1-5]' skills/stages/work/references/work-swarm.md` — stop_if: an entry condition duplicates a gate the check stage already owns
    - T4 degradation: one trigger per level in `work-swarm.md`, and the matching verdict rule in `check-risk.md` (owner: worker, writes `work-swarm.md` and `check-risk.md` only) — output: the word `degrade` in both, with a trigger each — check: `grep -qi 'degrade' skills/stages/work/references/work-swarm.md && grep -qi 'degrade' skills/stages/check/references/check-risk.md` — stop_if: a trigger needs a new verdict value
  - wave 2:
    - T5 TRM: `work-bounded.md`, `work-full.md` and `work.md` read TRM from evidence (tests exist, harness reproduces, gate green) and name the setting in `## Log` (owner: worker, writes those three files only) — output: three one-paragraph rules, no new field — check: `grep -qi 'TRM' skills/stages/work/references/work-bounded.md && grep -qi 'TRM' skills/stages/work/references/work-full.md` — stop_if: the rule needs a frontmatter key
  - phase check: `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh && cd cli && bun test`
- phase_slug: `caps`
  status: checked
  - goal: R7, R8 | depends_on: trm
  - surfaces: `skills/stages/work/references/work-swarm.md` (width paragraph), `skills/poteto/playbooks/teamwork.md` (pointer only), `skills/stages/check/references/check-exercise.md` | avoided: `agents/**`, `models.json`, `AGENTS.md`
  - escalate_when: Q7 is still open, since the number is the owner's
  - wave 1:
    - T6 width: one paragraph bounding a wave to five concurrent writers, one worktree each, coordinator the only committer, and a pointer from `teamwork.md` (owner: worker, writes those two files only) — output: the rule in one place, one pointer — check: `grep -qi 'five concurrent' skills/stages/work/references/work-swarm.md && grep -qi 'work-swarm' skills/poteto/playbooks/teamwork.md` — stop_if: Q7 open
    - T7 exercise: the exercise cites the feature-map entry it proves, or says the map has none for that surface (owner: engineer, writes `check-exercise.md` only) — output: one added line in the evidence step — check: `grep -qi 'feature map' skills/stages/check/references/check-exercise.md` — stop_if: create-verify's feature map format changes in the same PR
  - phase check: `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh && cd cli && bun test`

## Log
- 2026-12-18T02:35:00Z — layers — decision — owner 2026-12-18: the escalate_when on cli/src/plan/guard.ts is answered: a guard change is allowed inside this plan when the self-grant fixture shows the rule is absent, red test first, reviewed by the independent verifier
- 2026-12-18T02:35:15Z — layers — start — wave 2026-12-18: one engineer (opus) per plan in its own worktree, branch wave/trust, stuck-after 90 minutes
- 2026-12-18T02:44:46Z — caps — decision — lead choice, can be undone: R8 "the coordinator is the only committer" reads as the only committer to the integration target (the main checkout and the plan Log); each writer commits only on its own worktree branch, which keeps work-swarm.md Integrate and the teamwork PR-owner rule consistent
- 2026-12-18T03:00:46Z — layers — decision — baseline: 05aff7a923832837bc97fd3a50c06a83b9371d20 bash scripts/ci/test-guards.sh rc=0
- 2026-12-18T03:00:47Z — layers — done — T1-T2 by one engineer (opus), branch wave/trust, commit 36e3dc3, merged at 05aff7a; lead re-ran on the combined tree: test-guards.sh rc=0 (139 passed), validate-skills.sh rc=0, bun test 0 fail under umask 022, test-zhrn-ts.sh rc=0; red first: three SELF-GRANT cases in test-guards.sh passed where a refusal was expected; surfaces include cli/src/plan/guard.ts per the owner decision; PASS
- 2026-12-18T03:00:47Z — trm — done — T3-T5 by one engineer (opus), branch wave/trust, commit 6003d01, merged at 05aff7a; lead re-ran: validate-skills.sh rc=0, test-skill-scripts.sh rc=0 (133 passed); PASS (DESIGN deviation): any needs-review degrades an L4 or L5 run one level
- 2026-12-18T03:00:47Z — caps — done — T6-T7 by one engineer (opus), branch wave/trust, commit 34ba948, merged at 05aff7a; lead re-ran: validate-skills.sh rc=0, test-skill-scripts.sh rc=0; PASS (DESIGN deviation): the feature-map rule sits in check-exercise.md Report because a verify skill replaces steps 2-6
- 2026-12-18T03:19:25Z — layers — decision — lead 2026-12-18, the owner has not confirmed: after the independent verifier returned REQUEST_CHANGES at 05aff7a, the SELF-GRANT rule is tightened and widened. (1) An owner line approves only a glob it names exactly as "approve Review-exempt <glob>", never by substring. (2) An AGENTS.md that the base does not have is not a widening and passes; a range guard still sees a delete and re-add. (3) Removing an entry from High-risk paths or Always-review paths needs the same owner line, worded "approve removing <glob> from <list>", since it is the same self-grant. Undo: revert the fix commit on wave/trust
- 2026-12-18T03:44:10Z — layers — done — verifier blocker answered by the same engineer (opus), branch wave/trust, commits 995b4cc and 65177a1, merged at 56a2808; lead re-ran on the combined tree under umask 022: test-guards.sh rc=0 (148 passed), test-plan-guard.sh with --trailer and --range rc=0, bun test 0 fail, test-zhrn-ts.sh rc=0, validate-skills.sh rc=0, test-skill-scripts.sh rc=0; red first: test-guards.sh 139 passed and 9 failed before the fix; PASS
- 2026-12-18T04:46:08Z — layers — decision — owner 2026-12-18: confirms the lead decision of 2026-12-18T03:19:25Z (exact-token approval; an AGENTS.md absent at the base passes; a removal from High-risk or Always-review paths needs an owner line), and asks for one more fix round on cli/src/plan/guard.ts before a release carries the rule: a High-risk line added to a policy that has none, a negated approval line, and a tightening edit refused as a removal

## Validation

- 2026-12-18T03:44:10Z — phase `layers` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `bash scripts/ci/test-guards.sh` — exit 0, "guards: 148 passed, 0 failed"
  - `grep -c "^[0-9]\." skills/stages/retro/references/encoding-invariants.md` — exit 0, prints 12 (5 on the base, so the count alone does not prove seven layers; the verifier read lines 12-18)
  - `bash scripts/ci/validate-skills.sh` — exit 0, "25 skill(s) valid"
  - scope: on target — cli/src/plan/guard.ts changed under the owner decision in the Log; cli/tests/unit/plan/guard.test.ts carries the red test
  - proof_classes: output, unit, integration
  - requirements: R1 met (seven layers at skills/stages/retro/references/encoding-invariants.md:12; the acceptance command as the plan writes it has a doubled backslash and exits 1) | R2 met ("none yet" stated) | R6 met for this repository's AGENTS.md (a Review-exempt entry or a High-risk or Always-review removal without the exact owner line is refused; a lowered lane is refused by the older rule)
  - rollback_point: bf39de2ccdc399f8b95dedff917157a276e2da59
  - requests: 1. cli/src/plan/guard.ts:134 — on a policy with no High-risk line, adding one drops the Always-review fallback and passes with no owner line (not reachable with this AGENTS.md); 2. the tightened approval rule rests on a lead decision the owner has not confirmed (Log 2026-12-18T03:19:25Z); 3. cli/src/plan/guard.ts:829 — "I do not approve Review-exempt <glob>" approves; 4. cli/src/plan/guard.ts:853 — a trailing period, a comma list or a capital "Approve" refuses a real approval; 5. cli/src/plan/guard.ts:868 — a tightening edit is refused as a removal; 6. cli/src/plan/guard.ts:346 — a lane raise and an owner-approved lowering are both refused, stricter than the plan text
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-trust) judged in a read-only worktree and a throwaway repository, and the guard cannot prove it; owner approval is a declared line any writer can add; the rule is not live in this repository's hook until a zhrn release carrying it is on PATH; the F11 lane effect was read, not run
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: 56a280893ec0517c768eb03e20858f920ba5dd2b
- 2026-12-18T03:44:10Z — phase `trm` — verdict: APPROVED — mode: full
  - `grep -c "^### L[1-5]" skills/stages/work/references/work-swarm.md` — exit 0, prints 5 (exit 1 on the base)
  - `grep -qi degrade skills/stages/check/references/check-risk.md` — exit 0 (exit 1 on the base)
  - `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` — exit 0, "133 passed, 0 failed"
  - scope: on target — five reference files
  - proof_classes: output, unit, integration
  - requirements: R3 met (five levels) | R4 met (one degrade trigger per level after 65177a1) | R5 met (brief depth from TRM in work-bounded.md and work-full.md)
  - rollback_point: bf39de2ccdc399f8b95dedff917157a276e2da59
  - requests: none blocking; minor: skills/stages/work/references/work-swarm.md:36 lists only the Supervisor trigger for L5 while skills/stages/check/references/check-risk.md:21 says "L4 or L5"; any needs-review degrades an L4 run, and most surfaces here are always-review
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-trust) judged in a read-only worktree and a throwaway repository, and the guard cannot prove it
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: 56a280893ec0517c768eb03e20858f920ba5dd2b
- 2026-12-18T03:44:10Z — phase `caps` — verdict: APPROVED — mode: full
  - `grep -qi "feature map" skills/stages/check/references/check-exercise.md` — exit 0 (exit 1 on the base)
  - `grep -qi "five concurrent" skills/stages/work/references/work-swarm.md` — exit 0 (exit 1 on the base)
  - `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` — exit 0, "133 passed, 0 failed"
  - scope: on target — check-exercise.md, work-swarm.md and a pointer in teamwork.md
  - proof_classes: output, unit, integration
  - requirements: R7 met (skills/stages/check/references/check-exercise.md:29, in Report, as the Log deviation records) | R8 met (five concurrent writers; teamwork.md points and does not restate)
  - rollback_point: bf39de2ccdc399f8b95dedff917157a276e2da59
  - requests: none; proof set 2 applies, since the owner changed the width from three to five
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-trust) judged in a read-only worktree and a throwaway repository, and the guard cannot prove it
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: 56a280893ec0517c768eb03e20858f920ba5dd2b
- 2026-12-18T05:18:27Z — phase `layers` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `bash scripts/ci/test-guards.sh` — exit 0, "guards: 156 passed, 0 failed" (153 passed, 3 failed with guard.ts from 9300126)
  - `grep -c "^[0-9]\." skills/stages/retro/references/encoding-invariants.md` — exit 0, prints 12 (the verifier read lines 12-18 for the seven layers in the first round)
  - `bash scripts/ci/validate-skills.sh` — exit 0, "25 skill(s) valid"
  - scope: on target — the delta 56a2808..1d4cf58 for this plan is cli/src/plan/guard.ts, cli/tests/unit/plan/guard.test.ts, scripts/ci/test-guards.sh and one fixture, under the owner decisions in the Log
  - proof_classes: output, unit, integration
  - requirements: R1 met (unchanged since the first entry) | R2 met (unchanged) | R6 met (a High-risk line added to a policy that has none, a negated or embedded approval, and every removal from Always-review without the exact owner line are refused; a strictly broader literal <prefix>/** in the same list passes; 75 guard probes by the verifier, 0 mismatches)
  - rollback_point: bf39de2ccdc399f8b95dedff917157a276e2da59
  - requests: 1. cli/src/plan/guard.ts:843 — a prefix that opens an extglob group counts as broader, so `@(a/b)x` replaced by `@(a/**` passes with no owner line (needs an extglob entry in the base list; this repository has none); add "(" to the metacharacter class; 2. cli/src/plan/guard.ts:838 — a period followed by a trailing space refuses a real approval, left open on purpose; 3. cli/src/plan/guard.ts:346 — a lane raise and an owner-approved lowering are both refused, stricter than the plan text; 4. the comma list, a capital "Approve" and a glob with a space fail closed and were not re-run
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-trust) judged the delta 9300126..779a6c5 in a read-only worktree and throwaway repositories over four rounds, and the guard cannot prove it; owner approval is a declared line any writer can add, the guard checks its form only; the owner confirmation Log line of 2026-12-18T04:46:08Z was uncommitted at the judged SHA and is committed with this entry; the rule is not live in this repository's hook until a zhrn release carrying it is on PATH; the metacharacter rule has no red control in the suite
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: 1d4cf58cb88d972a9ed8abebac4698805d3ebfe7
- 2026-12-19T12:05:22Z — phase `layers` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `bash scripts/ci/test-guards.sh` — exit 0, "guards: 164 passed, 0 failed" (7 of the 8 new cases fail with guard.ts from 4bfe5188; the two-periods case is a control)
  - `grep -c "^[0-9]\." skills/stages/retro/references/encoding-invariants.md` — exit 0, prints 12 (the verifier read lines 12-18 for the seven layers)
  - `bash scripts/ci/validate-skills.sh` — exit 0, "25 skill(s) valid"
  - scope: on target — the delta 4bfe5188..05b75d9f for this plan is cli/src/plan/guard.ts, cli/tests/unit/plan/guard.test.ts, scripts/ci/test-guards.sh and the Current State line
  - proof_classes: output, unit, integration
  - requirements: R1 met (unchanged) | R2 met (unchanged) | R6 met (a prefix holding any of [ ] * ? ! + @ ( ) { } | never counts as broader; the exact phrase with one period then whitespace approves and two periods refuse; `bun test tests/unit/plan` 415 pass, 0 fail)
  - rollback_point: 4bfe5188a50bde5de5bb599b4148008f9d2d5614
  - requests: 1. .monows/plans/active/distilled-trust.md Current State said "CI-verified" with no CI run behind it (reworded after this entry); 2. the same line dropped the two open requests of the previous layers entry (restored after this entry); 3. `cd cli && bun test` exited 1 on cli/tests/unit/plan/migrate.test.ts:33 (a 5 s beforeAll timeout around reconstruct.sh, untouched by the delta, under load); re-run before merge; 4. the suite has no case for `@(a/b)x` replaced by `@(a/**` and no single-character control for "("; 5. no Log line records this fix round, which reverses a request recorded as left open on purpose; 6. backslash is outside the metacharacter class: sound by reading, not probed
  - proof_gaps: judge: independent is testimony: a separate verifier agent session judged 4bfe5188..05b75d9f in a read-only worktree, with two guard.ts mutants in a scratch clone, and the guard cannot prove it; CI state was not read; the SELF-GRANT cases run `bun cli/src/cli.ts` from source, and the rule is not live in this repository's hook until a zhrn release after 0.46.3 is on PATH; owner approval is a declared line any writer can add
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: 05b75d9f9f45a2cee679c90e49c4c4bbd0b319cf

## Current State and Next Action
- active_phase: caps
- lifecycle_status: in-progress
- blockers: none
- open_items: Verified locally, not yet in CI (2026-12-19): the extglob/brace prefix and the period-then-whitespace approval are fixed, with cases in guard.test.ts and test-guards.sh. Still open from the layers Validation entries: a lane raise and an owner-approved lowering are both refused (cli/src/plan/guard.ts:346); the comma list, a capital "Approve" and a glob with a space were not re-run; the requests on the 2026-12-19 layers entry. Owner-pending: SELF-GRANT is live in the hook only after a zhrn release carries it (CHANGELOG names the first release after 0.46.3); whether `AGENTS.md` needs a one-line pointer to the ladder
- exact_next_action: handoff closes the plan after the owner reads the open items
