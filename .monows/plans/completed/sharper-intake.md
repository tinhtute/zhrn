---
zhrn-plan: 1
lane: high-risk
base: 66b6d7ac2343e1fdc6aacbce12719e78af7bde49 rc=0
until: merged
roles: owner owner
phase: intake
a: goal 1 yes agent 66b6d7ac2343e1fdc6aacbce12719e78af7bde49 836342f44a69
p: intake 1 output,unit,model	bash scripts/ci/test-skill-scripts.sh	bash scripts/ci/test-formal-pilot.sh --only intake-sample	cd cli && bun test tests/unit/projection/documents.test.ts	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh
p: intake 2 output,unit,integration,model	bash scripts/ci/test-skill-scripts.sh	bash scripts/ci/test-formal-pilot.sh --only intake-sample	cd cli && bun test tests/unit/projection/documents.test.ts	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh	bash scripts/ci/test-autonomous-run.sh
v: intake 1 APPROVED full independent opus d5e1513e422541c11f781e7f35ea6d4e6af4e2d5 4c1e45e705e9
close: d5e1513e422541c11f781e7f35ea6d4e6af4e2d5
---
# sharper-intake

## Goal
- outcome: a clear request runs without a question, an unclear one becomes evidence and one round of plain questions, and `sharpen` offers a deeper version and never builds it unasked.
- success_signal: a planted contradiction comes back as one plain question, a clear task is not asked about, and a live run builds nothing bigger without a yes.
- actors: the owner; every agent that takes a request in.
- authority: `.monows/research/zhrn-autopilot-fde/prs/04-08.md` PR 6 on branch `feat/full-rewrite`; the owner, 2026-12-27, agreed that scratchpad prototypes and the `tla` package in the scratchpad need no question and never touch a customer's repository, and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - a lens the user names picks the deeper version, so the question is skipped then.
- requirements:
  - R1: sharpen restates the task, then asks one question with two options, each with agent time or "no measured runs yet"; it still only rewrites | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 6 R1, R2
  - R2: the sample's consistent model passes and its planted contradiction is a violation | acceptance: `bash scripts/ci/test-formal-pilot.sh --only intake-sample` | source: PR 6 R3
  - R3: brainstorm sends an unclear requirement to `unclear.md`, asks only when two readings differ, in one round, and otherwise writes its assumptions into the Goal | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 6 R4, R5
- non-goals:
  - NG1: no prototype, model or package inside a project; all live in the scratchpad.
  - NG2: no model for a requirement that is already clear.
  - NG3: no second confirmation after "build A".

## Phases and Verification
- approach: text in the skills that take a request in, and one sample model that this plan's proof and the local formal pilot run. Rejected: a new intake skill, because `sharpen` and `brainstorm` are already the way in.
- risks: the text checks prove the wording, not that an agent follows it → three live runs, in the Log.
- recovery: revert the commit.
- phase_slug: `intake`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `skills/reason/{sharpen,think}`, `skills/stages/brainstorm`, `skills/poteto-mode`, `cli/tests/formal/intake-sample`, `scripts/ci/test-skill-scripts.sh`, `CHANGELOG.md` | avoided: `cli/src`
  - escalate_when: the question needs more than two options.
  - tasks:
    - T1 the text, the sample and the checks (owner: writer) — check: `bash scripts/ci/test-skill-scripts.sh` — stop_if: a clear task gets a question

## Log
- 2026-12-27T03:56:06Z — intake — decision — live runs, one each, in scratch projects without a question tool: a clear task got no question; a planted contradiction was modelled in the scratchpad and came back as one question; sharpen restated the task, put its question in one round with two on an unclear metric and missing data, and stopped. No project file changed.
- 2026-12-27T04:04:55Z — intake — decision — three more live runs after the review fixes: sharpen on a one-line change asked nothing; on a slow import it put the one question and stopped; with a lens named it wrote the rewrite, built nothing and said the lint had not run, because the command was not allowed there.
- 2026-12-27T04:08:26Z — intake — decision — correction to the first entry: in the contradiction run the model was written but never ran, because installing the checker was not allowed there; the agent found the conflict by hand and asked one question. No live run shows an agent going from a checked model to the question; the commands and the sample files were run by hand and by the reviewer.
- 2026-12-27T04:08:26Z — intake — decision — left open, both low, from the second review: build A may still meet the review gate of brainstorm-lock step 10 when the scope is not bounded; brief.md read on its own still asks one question per missing element.
- 2026-12-27T04:09:07Z — intake — decision — proof set gains the autonomous-run test, class integration: the high-risk lane needs it, and that run locks a Goal and goes to a fake deploy.
- 2026-12-27T04:10:28Z — intake — decision — that integration proof reads none of the text changed here: it covers the path a clear request is sent down, not the new wording.

## Validation
- 2026-12-27T04:10:28Z — phase `intake` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-skill-scripts.sh` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --only intake-sample` — exit 0
  - `cd cli && bun test tests/unit/projection/documents.test.ts` — exit 0
  - `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh` — exit 0
  - `bash scripts/ci/test-autonomous-run.sh` — exit 0
  - proof_classes: output, unit, integration, model
  - judge: independent
  - judge_model: opus
  - judged_sha: d5e1513e422541c11f781e7f35ea6d4e6af4e2d5
  - first round on 3c19335d: REQUEST_CHANGES, eight findings, all fixed; second on 2079c8ab: APPROVE_WITH_REQUESTS, the record corrected, two low findings left open in the Log
  - NG3 is met when the scope is bounded; otherwise the review gate of the lock may still ask
  - requirements: R1 to R3 met
  - rollback_point: 66b6d7ac2343e1fdc6aacbce12719e78af7bde49
