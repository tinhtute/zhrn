---
zhrn-plan: 1
lane: high-risk
base: 48cfa61c9d1536692b2d83d404a3fca97ef05221 rc=0
until: merged
roles: owner owner
phase: move
a: goal 1 yes agent 48cfa61c9d1536692b2d83d404a3fca97ef05221 074128e85509
p: move 1 output,unit,integration	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-notice-pin.sh	cd cli && bun test tests/unit/check	bash scripts/ci/test-skill-scripts.sh	bash scripts/ci/test-plan-guard.sh
v: move 1 APPROVED full independent opus 2d72fabbbee4cd651e525ff34f0dad4fc5e94e34 20d1f6973561
close: 2d72fabbbee4cd651e525ff34f0dad4fc5e94e34
---
# interrogate

## Goal
- outcome: `/interrogate` runs alone on a change: adversaries try to break it, and it reports only findings that a rerun shows, each with its command and output. The multi-model panel of `check` moves there.
- success_signal: a run on a real change of this repository reports findings with a command and an output, and a high-risk plan still closes with `mode: full`.
- actors: the owner who asks for an adversarial review; agents that run `check`, which keeps the gate and both review axes.
- authority: issue #459; the owner, 2026-12-28, asked for it as the fourth of four skill PRs and agreed that it merges once an independent reviewer approves and CI is green.
- assumptions:
  - two adversaries by default, not one per model: the issue sets no number, and several models stay the owner's choice.
- requirements:
  - R1: `skills/stages/interrogate` is a valid skill that reports and never fixes, names a run as the only proof of a finding, accepts "no verified findings", and credits its source | acceptance: `bash scripts/ci/validate-skills.sh`, `bash scripts/ci/test-notice-pin.sh` | source: #459
  - R2: the panel's rules live in `interrogate`, `check` keeps the gate, plan alignment and the Spec and Standards axes, and `zhrn check panel` merges reports as before | acceptance: `cd cli && bun test tests/unit/check`, `bash scripts/ci/test-skill-scripts.sh` | source: #459
  - R3: a high-risk phase still needs `mode: full` with an independent judge, and closes with it | acceptance: `bash scripts/ci/test-plan-guard.sh` | source: #459
- non-goals:
  - NG1: a change of the flags, the output or the exit codes of `zhrn check panel`.
  - NG2: a change of what `check full` means or of who asks for it.
  - NG3: fixing what the trial run of `interrogate` finds.

## Phases and Verification
- approach: a skill in `skills/stages/` with the panel as its reference file; `check-review.md` keeps one line that points there. Rejected: leaving the panel in `check` and calling it from `interrogate`, because the two would share one text with two triggers.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: a text still sends the owner to the panel in `check` → search for every mention by name; the move weakens `check full` → `test-plan-guard.sh` and a verifier on the moved rules.
- recovery: revert the commit.
- phase_slug: `move`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `skills/stages/interrogate/**`, `skills/stages/check/references/check-review.md`, `skills/stages/README.md`, `skills/poteto-mode/playbooks/feature.md`, `skills/poteto-mode/NOTICE.md`, `cli/src/help.ts`, `.claude/skills/verify-zhrn/**`, `scripts/ci/test-notice-pin.sh`, `scripts/ci/fixtures/notice-pin/**`, `.monows/research/poteto-distilled/upstream-cursor.md`, `CHANGELOG.md`
  - escalate_when: `mode: full` or the guard would have to change.
  - tasks:
    - T1 add the skill, move the panel, update what names it (owner: writer) — check: `bash scripts/ci/validate-skills.sh` — stop_if: a rule of the panel is lost
    - T2 run the skill on a real change (owner: writer) — check: each finding rerun in a clean worktree — stop_if: a finding has no command

## Log
- 2026-12-28T06:57:25Z — move/T1 — done — 28d9def4: skill added, panel moved, texts that name it updated; validate-skills.sh ok
- 2026-12-28T06:57:25Z — move/T2 — done — trial on 34abf00b..5051a068 (cli/src/paths/index.ts, #474's extended-glob refusal), two adversaries, every finding rerun in a clean worktree and at the base: 3 new failures kept, 1 of them wider than the CHANGELOG accepts, 1 duplicate merged, 0 dropped; reported to the owner, not fixed (NG3)
- 2026-12-28T07:08:30Z — move — decision — review at 056e6692: a finding in uncommitted code was dropped, because the rerun used a bare checkout of head_sha; the skill now builds one scope tree, tried on staged, deleted, binary and untracked files. The owner-only trigger, the changed panel trigger and the dropped upstream flag are now said

## Validation
- 2026-12-28T07:11:57Z — phase `move` — verdict: APPROVED — mode: full
  - `bash scripts/ci/validate-skills.sh` — exit 0
  - `bash scripts/ci/test-notice-pin.sh` — exit 0
  - `cd cli && bun test tests/unit/check` — exit 0
  - `bash scripts/ci/test-skill-scripts.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - proof_classes: output, unit, integration
  - judge: independent
  - judge_model: opus
  - judged_sha: 2d72fabbbee4cd651e525ff34f0dad4fc5e94e34
  - review: two rounds by an independent agent; the first refused a rerun that lost uncommitted code
  - requirements: R1 to R3 met
  - rollback_point: 48cfa61c9d1536692b2d83d404a3fca97ef05221

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: the three failures the trial found in `zhrn` (Log, move/T2) wait for the owner
- absorb: the rules live in `skills/stages/interrogate/`
- exact_next_action: none
