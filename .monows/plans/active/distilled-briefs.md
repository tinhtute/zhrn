---
zhrn-plan: 1
lane: high-risk
base: 55d7033d0fc4642bd21fc968f91a9486cfeef838 rc=127
phase: a-brief
phase: b-evidence
after: b-evidence a-brief
phase: guard
after: guard a-brief,b-evidence
p: a-brief 1 output,unit,integration	test -f skills/poteto/references/brief.md && bash scripts/ci/test-brief-card.sh	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-skill-scripts.sh
p: b-evidence 1 output,unit,integration	bash scripts/ci/test-writing-rules.sh	grep -q technical-writing skills/poteto/playbooks/ship.md && grep -q technical-writing skills/stages/handoff/references/handoff.md	bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
p: guard 1 output,unit,integration	grep -q test-brief-card.sh .github/workflows/skills-ci.yml && grep -q test-brief-card.sh AGENTS.md	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-skill-scripts.sh
---
---
status: active
lane: high-risk
---
# Briefs and written evidence: two writing surfaces zhrn does not own yet

## Goal
- outcome: zhrn owns two writing surfaces it currently leaves to the operator's memory — (A) how a brief is diagnosed, rewritten into five elements and stripped of noise before a plan locks, and (B) how a PR body, a release note and a handoff carry evidence they can be checked against, without writing in someone else's voice — each tested by a script that fails when the rule is gone
- success_signal: (1) `bash scripts/ci/test-brief-card.sh` passes on the shipped card and fails on a fixture card missing the done-check line; (2) `bash scripts/ci/test-writing-rules.sh` passes on the shipped rules and fails on a fixture PR body that states a number with no artifact behind it; (3) `skills/poteto/SKILL.md` routes a brief question to the card and `skills/tools/technical-writing/SKILL.md` routes PR, release and handoff to the three shapes; (4) `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` pass on the final tree
- actors: the owner writing a brief; agents that lock a plan; agents that write a PR body, a release note or a handoff; reviewers reading them
- authority: `.monows/research/poteto-distilled/analysis.md` §1.2 (the five elements and the two things to leave out are pstack 0.15.51's, translated) and §5.1; `cursor/plugins pstack` 0.15.51 `docs/guide/02-poteto-mode.md` lines 44-48 and 56-59; `DeaglePC/poteto-distilled` `skills/poteto-distilled/SKILL.md` lines 51-63; `skills/stages/brainstorm/references/brainstorm-lock.md` step 4; `skills/tools/technical-writing/{SKILL.md,references/}` as shipped at `cli/v0.46.3`; owner brief 2026-12-17 (P1)
- requirements:
  - R1: `skills/poteto/references/brief.md` states the five elements (goal, done check, proof, known context, real constraints), the three strip rules (the how, the step list, the theory of the cause) and the one exception for the how (a low-TRM, high-risk step), and each of the five has a one-line test the reader can apply | acceptance: `bash scripts/ci/test-brief-card.sh` | source: Q1, analysis.md §1.2
  - R2: the card carries a diagnosis table: which element is missing → the one question that adds it, so a vague brief is repaired instead of rewritten from scratch | acceptance: `grep -q '^| missing' skills/poteto/references/brief.md && bash scripts/ci/test-brief-card.sh` | source: Q1
  - R3: `skills/poteto/SKILL.md` routes a brief-shaped request to the card in one row, without adding a playbook or a second router | acceptance: `grep -q 'references/brief.md' skills/poteto/SKILL.md` | source: Q2
  - R4: `skills/stages/brainstorm/references/brainstorm-lock.md` step 4 names the card before it asks the boundary questions, so a lock asks for the missing element rather than a general clarification | acceptance: `grep -q 'brief.md' skills/stages/brainstorm/references/brainstorm-lock.md` | source: Q2
  - R5: `skills/tools/technical-writing/references/technical-writing.md` (or its companion) defines three shapes — PR body, release note, handoff — and each requires a pointer per claim: a path, a command with its output, or a URL | acceptance: `bash scripts/ci/test-writing-rules.sh` | source: Q3
  - R6: the same rules forbid an unsupported number and a first-person experience claim that no artifact in the repository or the plan supports, and forbid attributing a claim to a named person without a link | acceptance: `grep -qi 'unsupported number' skills/tools/technical-writing/references/technical-writing.md && bash scripts/ci/test-writing-rules.sh` | source: Q3
  - R7: `skills/poteto/playbooks/ship.md` (release note) and `skills/stages/handoff/references/handoff.md` (handoff prose) point at the three shapes instead of restating them | acceptance: `grep -q 'technical-writing' skills/poteto/playbooks/ship.md && grep -q 'technical-writing' skills/stages/handoff/references/handoff.md` | source: Q4
  - R8: two scripts with fixtures live under `scripts/ci/`, run by `skills-ci.yml`, and each fails on its negative fixture while leaving the checkout untouched | acceptance: `bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh && git status --porcelain --untracked-files=no` | source: Q5
- non-goals:
  - NG1: no new skill, no new playbook and no second router; the card is a reference under the existing router
  - NG2: no edit to `skills/reason/in-your-own-words/` — its body is a verbatim pstack copy per `skills/poteto/NOTICE.md:10`, so a divergence there would falsify the NOTICE
  - NG3: no style verdict or voice scoring; the rules are checkable pointers, not taste
  - NG4: no change to a published skill's frontmatter `name` or `description`, so installed consumers keep matching

## Map
- Q1: Is the five-element card a new skill, a reference under `skills/poteto/`, or text inside `brainstorm`? | type: grill | by: brief | blocked_by: none | status: decided → a reference under `skills/poteto/`, routed in one row: a new skill costs context on every turn and NG1 keeps the router count stable | evidence: analysis.md §5.1; owner brief 2026-12-17
- Q2: Where does the card get read in the lifecycle? | type: grill | by: brief | blocked_by: none | status: decided → `brainstorm-lock.md` step 4, the one step that already asks the boundary questions | evidence: brainstorm-lock.md step 4
- Q3: What does "có bằng chứng" mean for prose, in one rule? | type: grill | by: brief | blocked_by: none | status: decided → every claim carries a pointer, and a number without an artifact is refused | evidence: analysis.md §5.2; `check.md` proof classes
- Q4: Does the release note belong to `ship.md` or to `technical-writing`? | type: grill | by: brief | blocked_by: none | status: decided → the shape lives in `technical-writing`; `ship.md` only points at it, so a consumer without `ship` still gets the shape | evidence: skills/stages/README.md (ship is an add-on playbook, not a stage)
- Q5: Do the two new `scripts/ci/` guards belong in `skills-ci.yml` as new jobs, or inside `test-skill-scripts.sh`? | type: grill | by: HITL | blocked_by: none | status: decided → steps in `skills-ci.yml`, as R8 and T7 already state | evidence: user 2026-12-18

## Phases and Verification
- approach: three phases. `a-brief` ships the card and its two wiring greps plus the first guard; `b-evidence` ships the three shapes and the second guard; `guard` wires both into CI, runs the gates and re-reads the diff for a rule that is stated twice. Rejected: putting the card in `brainstorm-lock.md` itself (it would grow a stage reference that every lock reads) and editing `in-your-own-words` (NG2).
- constraints: branch `docs/poteto-distilled-plans` off `55d7033d`; `skills/poteto/**` and `scripts/ci/**` are always-review paths, so the PR names both; every edit under `skills/stages/*/references/` is followed by `cd cli && bun test`; the card stays under 60 lines; the two guards use only shell and `python3 -I`
- risks: a card that grows a second procedure duplicates `in-your-own-words` → the card carries the five elements and the diagnosis table only, and R3 keeps one route; a checker that greps for prose is brittle → each guard also runs a negative fixture, so a reworded rule that loses force fails the same test; the release-note shape may disagree with `ship.md`'s existing wording → R7 points rather than restates, and the divergence is caught by the grep
- recovery: `git revert` the phase's commits; both guards are additive files, so a revert restores the prior CI exactly
- seams: `scripts/ci/validate-skills.sh` (existing, frontmatter only), `scripts/ci/test-skill-scripts.sh` (existing pattern), `.github/workflows/skills-ci.yml` (job list), the router row in `skills/poteto/SKILL.md`, `brainstorm-lock.md` step 4
- phase_slug: `a-brief`
  status: in-progress
  - goal: R1, R2, R3, R4, R8 | depends_on: none
  - surfaces: `skills/poteto/references/brief.md` (new), `skills/poteto/SKILL.md`, `skills/stages/brainstorm/references/brainstorm-lock.md`, `scripts/ci/test-brief-card.sh` (new) | avoided: `skills/reason/in-your-own-words/**`, `skills/poteto/playbooks/**`
  - escalate_when: the router row cannot be added without exceeding the router's shape, or `brainstorm-lock.md` step 4 has no room for one more name
  - wave 1:
    - T1 card: the five elements, the three strip rules, the one exception, and the diagnosis table (owner: worker, writes `skills/poteto/references/brief.md` only) — output: a card under 60 lines — check: `test -f skills/poteto/references/brief.md && wc -l < skills/poteto/references/brief.md` — stop_if: the card starts describing a second procedure
    - T2 wiring: one router row and one name in `brainstorm-lock.md` step 4 (owner: worker, writes those two files only) — output: two one-line references — check: `grep -q 'references/brief.md' skills/poteto/SKILL.md && grep -q 'brief.md' skills/stages/brainstorm/references/brainstorm-lock.md` — stop_if: `cd cli && bun test` fails on a projected reference
    - T3 guard: `scripts/ci/test-brief-card.sh` with a positive run and a negative fixture missing the done-check line (owner: engineer, writes that script and its fixture under `scripts/ci/fixtures/` only) — output: both runs behave as R8 says — check: `bash scripts/ci/test-brief-card.sh` — stop_if: the fixture directory pattern would collide with `bad-skill/`
  - phase check: `bash scripts/ci/test-brief-card.sh && bash scripts/ci/validate-skills.sh`
- phase_slug: `b-evidence`
  status: planned
  - goal: R5, R6, R7 | depends_on: a-brief
  - surfaces: `skills/tools/technical-writing/SKILL.md`, `skills/tools/technical-writing/references/technical-writing.md` (and one companion if the shapes belong there), `skills/poteto/playbooks/ship.md`, `skills/stages/handoff/references/handoff.md` | avoided: `skills/poteto/references/brief.md`, `scripts/ci/**`
  - escalate_when: the three shapes do not fit the existing reference without a restructure of `technical-writing`
  - wave 1:
    - T4 shapes: three shapes — PR body, release note, handoff — each with the pointer rule and the two refusals (owner: engineer, writes the `technical-writing` files only) — output: one heading per shape, each with a pointer rule — check: `grep -c '^## ' skills/tools/technical-writing/references/technical-writing.md` — stop_if: a shape needs a field the repository cannot supply
    - T5 pointers: `ship.md` and `handoff.md` name `technical-writing` for the shape instead of restating it (owner: worker, writes those two files only) — output: one sentence each — check: `grep -q 'technical-writing' skills/poteto/playbooks/ship.md && grep -q 'technical-writing' skills/stages/handoff/references/handoff.md` — stop_if: either file already owns a conflicting rule, which is then a Q for the owner
  - wave 2:
    - T6 guard: `scripts/ci/test-writing-rules.sh` with a positive run and a negative fixture PR body carrying a number and no artifact (owner: engineer, writes the script and its fixtures only) — output: the negative fixture fails the run — check: `bash scripts/ci/test-writing-rules.sh` — stop_if: the checker cannot tell a number from a version string without a second rule
  - phase check: `bash scripts/ci/test-writing-rules.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh`
- phase_slug: `guard`
  status: planned
  - goal: R8 | depends_on: a-brief, b-evidence
  - surfaces: `.github/workflows/skills-ci.yml`, `AGENTS.md` (Gate Commands list), `cli/tests/` only if a projection test needs the new file | avoided: `cli/src/**`
  - escalate_when: Q5 is still open, since the wiring into CI depends on the answer
  - wave 1:
    - T7 wiring: both guards as steps in `skills-ci.yml` and in the AGENTS.md gate list (owner: worker, writes those two files only) — output: CI runs both on a PR that touches a skill | check: `grep -q 'test-brief-card.sh' .github/workflows/skills-ci.yml && grep -q 'test-brief-card.sh' AGENTS.md` — stop_if: Q5 is open
    - T8 dedup pass: re-read the final diff for a rule stated both in a card and in a skill, and delete the weaker copy (owner: engineer, may touch only the files R1-R7 name) — output: a diff where every rule has one home — check: `bash scripts/ci/validate-skills.sh && cd cli && bun test` — stop_if: a deletion would change a published `description`
  - phase check: `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh && cd cli && bun test`

## Log
- 2026-12-18T02:35:15Z — a-brief — start — wave 2026-12-18: one engineer (opus) per plan in its own worktree, branch wave/briefs, stuck-after 90 minutes

## Validation

## Current State and Next Action
- active_phase: a-brief
- lifecycle_status: in-progress
- blockers: none
- open_items: the exact pointer format for a handoff line
- exact_next_action: work full phase a-brief
