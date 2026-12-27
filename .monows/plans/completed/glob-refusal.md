---
zhrn-plan: 1
lane: high-risk
base: 34abf00b46f1d871e301cacf1354376163f3408f rc=0
until: merged
roles: owner owner
phase: refuse
a: goal 1 yes agent 34abf00b46f1d871e301cacf1354376163f3408f fcaaac5f1e0b
p: refuse 1 output,unit,integration,property,model	cd cli && bun test tests/unit/paths -t 'extended glob'	cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-behaviour-list.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts
v: refuse 1 APPROVED full independent opus 5051a06830cb3b2a7e2d6014e37558bd3c901d53 0e886ef470f8
close: 5051a06830cb3b2a7e2d6014e37558bd3c901d53
---
# glob-refusal

## Goal
- outcome: a path glob that holds an extended glob, `!(`, `@(`, `?(`, `+(` or `*(`, is refused with one message that names the pattern; every other glob gives the answer it gave before.
- success_signal: the five forms are refused whatever the path, and generated globs that are not refused match as the matcher before this change did.
- actors: repositories that list globs in `AGENTS.md` or `.monows/proof-policy.json`; `zhrn plan guard` and `zhrn check risk`, which read them.
- authority: `.monows/research/zhrn-autopilot-fde/prs/01c-packages.md` rewrite 2 on branch `feat/full-rewrite`; the owner, 2026-12-27, agreed to reuse draft #474 for it and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - the refusal is worth having on its own, also if the next rewrite, `picomatch`, is dropped: it removes the extended-glob half of the matcher.
- requirements:
  - R1: each of the five forms is refused with one message that names the pattern and the opener, whatever the path, and the guard and the risk check fail closed on it | acceptance: `cd cli && bun test tests/unit/paths -t 'extended glob'` | source: rewrite 2
  - R2: a look-alike that is no extended glob (a bare group, an escaped opener, an opener inside a closed bracket) and every other glob match as before | acceptance: `cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts` | source: rewrite 2
- non-goals:
  - NG1: another matcher or a new dependency.
  - NG2: a change in `cli/src/plan` or `cli/src/check`.

## Phases and Verification
- approach: one scan of the pattern, before any path is read, finds an opener the matcher could reach and throws; the extended-glob half of the matcher is then dead and goes. Rejected: throwing only inside the matcher, because the answer would then depend on the path.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: the scan and the matcher disagree on where a bracket closes → the matcher still throws where the old one entered its extended-glob code, and `differential.ts` compares generated pairs with the old matcher.
- recovery: revert the commit.
- phase_slug: `refuse`
  - goal: R1, R2 | depends_on: none
  - surfaces: `cli/src/paths/index.ts`, `cli/tests/unit/paths/paths.test.ts`, `cli/tests/formal/paths-index/**`, `CHANGELOG.md`
  - escalate_when: a glob that is no extended glob changes its answer.
  - tasks:
    - T1 refuse the five forms and drop the dead code (owner: writer) — check: `cd cli && bun test tests/unit/paths -t 'extended glob'` — stop_if: a glob this repository uses is refused

## Log
- 2026-12-27T05:43:07Z — refuse — decision — differential.ts, seeds 1 to 3, 2597550 pairs against the matcher at c06c0470: 0 differences; 297512 pairs were refused because BASE entered, or could enter, its extended-glob code.
- 2026-12-27T05:43:35Z — refuse — decision — corrects the line above: 297516 pairs, not 297512, were refused although BASE did not enter its extended-glob code on that path, and 194776 where it did. The comparison now lives in cli/tests/replay/paths-glob.ts, because knip reports a script it cannot reach.
- 2026-12-27T06:03:02Z — refuse — decision — after the first review: the refusal says what to write instead, the escaped look-alike has a test, and CHANGELOG names the limit on a proof policy that held such a glob. No code change for that limit: NG2, and no release accepted a version 2 policy.
- 2026-12-27T06:04:48Z — refuse — decision — the escaped look-alike test row now has the escape after another item; with the escape line of the scan deleted the test fails, which the earlier row did not

## Validation
- 2026-12-27T06:06:05Z — phase `refuse` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/paths -t 'extended glob'` — exit 0
  - `cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts` — exit 0
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: 5051a06830cb3b2a7e2d6014e37558bd3c901d53
  - Independent review: APPROVED at 5051a06830cb3b2a7e2d6014e37558bd3c901d53 after two rounds, no open finding; 19 million globs with no missed opener.
  - requirements: R1 to R2 met
  - rollback_point: 34abf00b46f1d871e301cacf1354376163f3408f
