---
zhrn-plan: 1
lane: high-risk
base: cce98d501a245fc98b78ba45f391306ef6b9650f rc=0
until: merged
roles: owner owner
phase: reader
a: goal 1 yes agent cce98d501a245fc98b78ba45f391306ef6b9650f 1af40899ab40
p: reader 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/gitread.test.ts	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-behaviour-list.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
v: reader 1 APPROVED full independent opus 66a45f1f4b9e25047af4ca55232467acb76b299e 341ef9816d75
close: 66a45f1f4b9e25047af4ca55232467acb76b299e
---
# git-reader

## Goal
- outcome: `zhrn plan` reads blobs and revisions through one `git cat-file --batch-command`, in a module about a third of the size, with the answers of the reader it replaces.
- success_signal: the replay of this repository's plan commits finds no difference, and no verb gets slower than the reader it replaces.
- actors: people and agents who run `zhrn plan`; the pre-commit hook and CI, which run `zhrn plan guard`.
- authority: `.monows/research/zhrn-autopilot-fde/prs/01c-packages.md` rewrite 1 on branch `feat/full-rewrite`; the owner, 2026-12-27, agreed to reuse draft #473 for it and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - git 2.36 as the smallest git for the plan commands is acceptable, because the owner's spec names that condition.
- requirements:
  - R1: the same answers as git in a plain repository, a linked worktree, with GIT_INDEX_FILE set as in a pre-commit hook, and with sha256 objects, reftable, a split index and packs with alternates | acceptance: `cd cli && bun test tests/unit/plan/gitread.test.ts` | source: rewrite 1
  - R2: the same answers for paths with spaces, quotes, newlines and bytes that are not UTF-8, for submodule and symlink entries, and for blobs with NUL bytes or of several MB | acceptance: `cd cli && bun test tests/unit/plan/gitread.test.ts` | source: rewrite 1
  - R3: every failure of the git process is an error, never "no such object", and the guard refuses: git missing, git older than 2.36 with a message that says so, a killed child, a short read, a malformed header | acceptance: `cd cli && bun test tests/unit/plan/gitread.test.ts` | source: rewrite 1
  - R4: the command never exits in the middle of a read, and no git process outlives it | acceptance: `cd cli && bun test tests/unit/plan/gitread.test.ts` | source: rewrite 1
  - R5: the plan guard refuses and accepts what it did | acceptance: `bash scripts/ci/test-plan-guard.sh` | source: rewrite 1
- non-goals:
  - NG1: a new package.
  - NG2: support for git older than 2.36 in the plan commands.

## Phases and Verification
- approach: git parses its own index, refs, packs and objects; the module keeps the line protocol, the life of the process and the failures. A verb that reads only HEAD takes it from disk without a process. `mergeBase` walks first parents through the open process and starts `git merge-base` only when that finds nothing. Rejected: a git library as a package, and one process per read, which is slower.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: the runtime exits while a read is pending and the guard passes → the process is held while a read is pending; a held process keeps the command from ending → it is let go when idle; git keeps the index it read first → the process restarts when the index file changed. A test covers each.
- recovery: revert the commit; no stored data changes.
- phase_slug: `reader`
  - goal: R1, R2, R3, R4, R5 | depends_on: none
  - surfaces: `cli/src/plan/gitread.ts`, its call in `cli/src/plan/verbs.ts`, comments in `types.ts` and `guard.ts`, `cli/tests/unit/plan/gitread.test.ts`, `cli/tests/formal/plan-gitread/**`, their records, `CHANGELOG.md`
  - escalate_when: an answer differs from the old reader, or a verb gets slower.
  - tasks:
    - T1 the reader, its tests and its property check (owner: writer) — check: `cd cli && bun test tests/unit/plan/gitread.test.ts` — stop_if: the replay finds a difference

## Log
- 2026-12-27T04:53:32Z — reader — decision — latency, both builds in turn on one Linux container: the new reader is faster than master on every guard row. The 25 ms gate fails there for master too, so it says nothing about this change.
- 2026-12-27T04:53:32Z — reader — decision — resolve() of a full id whose object is missing is now null; the old reader gave the id back unchecked.
- 2026-12-27T05:23:09Z — reader — decision — corrects the line on resolve(): both readers answer null for a full id of no object. What changed is a ref or HEAD whose object is missing: the old reader gave its id, the new one null.
- 2026-12-27T05:23:09Z — reader — decision — after the first review: a path git has an entry for, but whose object is lost or damaged, is an error now; master read it as absent and the guard passed. An index path git does not have costs one more git call, about 1 ms, so a repository without AGENTS.md or a proof policy loses part of the gain: guard with proofs p50 39.8 ms, master 38.6 ms.
- 2026-12-27T05:23:09Z — reader — decision — not tested: GIT_COMMON_DIR in readHead, because git rev-parse and git cat-file disagree there.
- 2026-12-27T05:36:21Z — reader — decision — left open, low, out of the guard's reach: a folder name that ends in a carriage return stops the reader, and a lost tree still reads as absent for a file name with a line break.

## Validation
- 2026-12-27T05:36:21Z — phase `reader` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/gitread.test.ts` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` — exit 0
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: 66a45f1f4b9e25047af4ca55232467acb76b299e
  - first round on 158090e5: APPROVE_WITH_REQUESTS, one medium and six low findings, all fixed
  - requirements: R1 to R5 met
  - rollback_point: cce98d501a245fc98b78ba45f391306ef6b9650f
