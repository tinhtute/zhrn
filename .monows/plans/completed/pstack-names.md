---
zhrn-plan: 1
lane: high-risk
base: 32ce2ccb8023b9f761152e6059f0812139faa4ff rc=0
until: merged
roles: owner owner
phase: rename
a: goal 1 yes agent 32ce2ccb8023b9f761152e6059f0812139faa4ff 6c007950bded
p: rename 1 output,unit,integration	test -z "$(git ls-files skills/poteto skills/reason/ambition skills/tools/create-verify agents/architect.md)" && test "$(git ls-files skills/poteto-mode skills/reason/sharpen skills/tools/create-verification-skill agents/challenger.md | wc -l)" -eq 32	bash scripts/ci/test-skill-scripts.sh	cd cli && bun test tests/unit/check/risk.test.ts	bash scripts/ci/test-reinstall-all.sh	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-agent-models.sh	bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-autonomous-run.sh
v: rename 1 APPROVED full independent opus 5af077f75b1d2ea9ba36db8689956b0862fff32e b71f683bb124
close: 5af077f75b1d2ea9ba36db8689956b0862fff32e
---
# pstack-names

## Goal
- outcome: skills, playbooks and the challenger agent carry pstack's names everywhere, and a machine with the old names loses them on reinstall.
- success_signal: no old name is left outside history, the review rules cover the renamed folder, and a reinstall over the old names leaves only the new ones.
- actors: the owner, who asked for the names; the writer; an independent verifier.
- authority: the owner, 2026-12-27, on the merge of #489 and then steps 2, 6, 5 and the package PRs of plan #448: "Mỗi PR chỉ merge khi reviewer độc lập duyệt và CI xanh". The owner was told before that `/poteto` becomes `/poteto-mode` with no alias.
- assumptions:
  - a repository outside this one that lists `skills/poteto/**` updates its own `AGENTS.md`; the CHANGELOG says so.
- requirements:
  - R1: the old paths are gone and the new ones hold the same 32 files | acceptance: `test -z "$(git ls-files skills/poteto skills/reason/ambition skills/tools/create-verify agents/architect.md)" && test "$(git ls-files skills/poteto-mode skills/reason/sharpen skills/tools/create-verification-skill agents/challenger.md | wc -l)" -eq 32` | source: prs/01-02, PR 2 R1; one file more than at its writing
  - R2: no old path or name is left outside history and the code that retires them | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 2 R2 to R4
  - R3: the renamed folder keeps its review rules | acceptance: `cd cli && bun test tests/unit/check/risk.test.ts` | source: PR 2 R5
  - R4: a reinstall removes `poteto`, `ambition`, `create-verify` and the agent `architect` when they are ours, folder and symlink, and keeps a user's own | acceptance: `bash scripts/ci/test-reinstall-all.sh` | source: PR 2 R6
  - R5: attribution and agent policy follow the names | acceptance: `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-agent-models.sh` | source: PR 2 R7
  - R6: the scripts that open renamed files still work | acceptance: `bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-autonomous-run.sh` | source: PR 2 R8
- non-goals:
  - NG1: no alias, and no change to what any step does.
  - NG2: completed plans, dated research, evals, frozen fixtures and `site/` images keep the old names; so do the commit type `perf` and `ship` as a verb.

## Phases and Verification
- approach: moves and edits in one commit, since `validate-skill.sh` refuses a `name:` that differs from its folder.
- risks: installing pstack beside zhrn now collides on the shared names → recorded in `skills/poteto-mode/NOTICE.md`. The lock file of `npx skills` may keep an old name; not verified.
- recovery: revert the commit and reinstall.
- phase_slug: `rename`
  - goal: R1, R2, R3, R4, R5, R6 | depends_on: none
  - surfaces: the three skill folders, `agents/`, `models.json`, `AGENTS.md`, `README.md`, `llm.txt`, the installer scripts, the tests and records that name them | avoided: `.monows/plans/completed/`, `cli/src` beyond two strings
  - escalate_when: a user's own skill or agent of an old name would be removed.
  - tasks:
    - T1 the renames and the retirement (owner: writer) — check: `bash scripts/ci/test-reinstall-all.sh` — stop_if: a target path already exists

## Log
- 2026-12-27T03:40:39Z — rename — decision — The review lists of AGENTS.md keep skills/poteto/** beside skills/poteto-mode/**: the guard lets only the owner approve removing a path, and the old one matches nothing.

## Validation
- 2026-12-27T03:49:25Z — phase `rename` — verdict: APPROVED — mode: full
  - `test -z "$(git ls-files skills/poteto skills/reason/ambition skills/tools/create-verify agents/architect.md)" && test "$(git ls-files skills/poteto-mode skills/reason/sharpen skills/tools/create-verification-skill agents/challenger.md | wc -l)" -eq 32` — exit 0
  - `bash scripts/ci/test-skill-scripts.sh` — exit 0
  - `cd cli && bun test tests/unit/check/risk.test.ts` — exit 0
  - `bash scripts/ci/test-reinstall-all.sh` — exit 0
  - `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-agent-models.sh` — exit 0
  - `bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-autonomous-run.sh` — exit 0
  - proof_classes: output, unit, integration
  - judge: independent
  - judge_model: opus
  - judged_sha: 5af077f75b1d2ea9ba36db8689956b0862fff32e
  - first round on e25e62f1: APPROVE_WITH_REQUESTS, five low findings, all fixed
  - requirements: R1 to R6 met
  - rollback_point: 32ce2ccb8023b9f761152e6059f0812139faa4ff
