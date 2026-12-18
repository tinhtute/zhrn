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
  status: in-progress
  - goal: R1, R2, R6 | depends_on: none
  - surfaces: `skills/stages/retro/references/encoding-invariants.md`, `scripts/ci/test-guards.sh`, `scripts/ci/fixtures/**` (one new fixture) | avoided: `cli/src/plan/guard.ts` unless the fixture shows the rule is absent, `AGENTS.md`
  - escalate_when: the fixture needs a guard change in `cli/src/plan/guard.ts`, which turns this into a separate high-risk change
  - wave 1:
    - T1 seven layers: rewrite the head of `encoding-invariants.md` as the seven layers in investment order with the climb rule and one worked example or "none yet" per layer (owner: engineer, writes that file only) — output: seven numbered layers, one example each — check: `grep -c '^[0-9]\\.' skills/stages/retro/references/encoding-invariants.md` — stop_if: an existing layer description contradicts the ordering and the owner must choose
    - T2 self-grant fixture: a staged fixture that lowers `lane:` and one that adds a `Review-exempt paths:` line without an owner Log line, both expected refused (owner: engineer, writes `scripts/ci/test-guards.sh` and `scripts/ci/fixtures/**` only) — output: both refusals pass as expected — check: `bash scripts/ci/test-guards.sh` — stop_if: escalate_when fires
  - phase check: `bash scripts/ci/test-guards.sh && bash scripts/ci/validate-skills.sh`
- phase_slug: `trm`
  status: planned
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
  status: planned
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

## Validation

## Current State and Next Action
- active_phase: layers
- lifecycle_status: in-progress
- blockers: none
- open_items: whether `AGENTS.md` needs a one-line pointer to the ladder
- exact_next_action: work full phase layers
