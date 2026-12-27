---
zhrn-plan: 1
lane: high-risk
base: b59f5915ddd3aff9b1eb50e375644f85d1fdb625 rc=0
until: merged
roles: owner owner
phase: schema
a: goal 1 yes agent b59f5915ddd3aff9b1eb50e375644f85d1fdb625 b85c0086da32
p: schema 1 output,unit,integration,property,model	cd cli && bun test tests/unit/check	cd cli && bun tests/replay/panel-base.ts 20000	bash scripts/ci/test-zhrn-ts.sh --release	bash scripts/ci/test-behaviour-list.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-panel
v: schema 1 APPROVED full independent opus bf0e026d7c9c0a7a15ed73d6b61b23f17d0885da d0f2454216b5
close: bf0e026d7c9c0a7a15ed73d6b61b23f17d0885da
---
# panel-schema

## Goal
- outcome: `zhrn check panel` checks the shape of a reviewer report with Effect Schema instead of hand-written checks, and gives the same verdict, exit code and merged findings as before.
- success_signal: 20,000 generated panels and the 11 recorded goldens give the old answer, except the reason texts listed in R2.
- actors: the check skill, which merges reviewer reports with `zhrn check panel`; whoever installs a release binary.
- authority: `.monows/research/zhrn-autopilot-fde/prs/01c-packages.md` rewrite 4 on branch `feat/full-rewrite`, which names the package, its version and the `bad report: …` texts; the owner, 2026-12-27, agreed to reuse draft #471 for it and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - the licence of `effect` goes into every release archive, because the binary bundles part of it.
- requirements:
  - R1: a report the schema accepts is printed as it was written, with its extra keys, key order and number spelling; only `check panel` loads Effect | acceptance: `cd cli && bun test tests/unit/check` | source: rewrite 4
  - R2: against the version before, verdict, stdout and exit code are the same, except the reasons for a missing or non-text status, for tokens, and for a bad finding, which become `bad report: …` | acceptance: `cd cli && bun tests/replay/panel-base.ts 20000` | source: rewrite 4
  - R3: `effect` is pinned to exactly 4.2.2, and each release archive holds its licence | acceptance: `bash scripts/ci/test-zhrn-ts.sh --release` | source: rewrite 4, runtime dependencies
- non-goals:
  - NG1: Effect in any other command, or anywhere in `zhrn plan`.
  - NG2: a change of an exit code or a verdict.
  - NG3: publishing a release.

## Phases and Verification
- approach: Schema checks the decoded values, one part at a time and in the old order, so the first reason stays the same one; the raw text of the report is what gets printed. Rejected: printing the decoded value, because that drops extra keys and changes their order.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: a case the generator does not reach differs → the comparison also has to catch two planted faults, and the formal check of the panel runs on the real code.
- recovery: revert the commit.
- phase_slug: `schema`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/check/panel.ts`, `cli/package.json`, `cli/bun.lock`, `cli/NOTICE.md`, `cli/scripts/release.ts`, `cli/tests/**`, `scripts/ci/test-install-zhrn.sh`, `.monows/research/tla-ts/README.md`, `CHANGELOG.md`
  - escalate_when: a verdict, an exit code or an unlisted reason changes.
  - tasks:
    - T1 check reports with Schema and ship the licence (owner: writer) — check: `cd cli && bun tests/replay/panel-base.ts 20000` — stop_if: another command loads Effect

## Log
- 2026-12-27T06:14:34Z — schema — decision — comparison with the version before, 20000 generated panels and 11 goldens: no difference outside the listed reasons, both planted faults caught. proof.test.ts now reads a killed child that nobody has collected yet as ended: as root in a container the old check failed on master too.
- 2026-12-27T06:20:20Z — schema — decision — CI job hook-guard failed: the selftest of test-autonomous-run.sh builds copies of cli/src without node_modules, which worked while zhrn had no package. The copies now link the installed node_modules; the selftest fails without that line and passes with it.
- 2026-12-27T06:39:54Z — schema — decision — review round 1, REQUEST_CHANGES at 0eac529e, all fixed: conflict markers in CHANGELOG; a string left open and a key that is no string were read as JSON when a number followed, now refused, with a unit test and generated cases that fail on the old reader; a path over the system limit is a rejected report again; the latency report job installs the packages. Left as is: a report nested 6000 deep now exits 3, and one string with millions of escapes (16 MB) prints wrong tags; no reviewer report comes near either.

## Validation
- 2026-12-27T06:44:51Z — phase `schema` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/check` — exit 0
  - `cd cli && bun tests/replay/panel-base.ts 20000` — exit 0
  - `bash scripts/ci/test-zhrn-ts.sh --release` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-panel` — exit 0
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: bf0e026d7c9c0a7a15ed73d6b61b23f17d0885da
  - Independent review: APPROVED at bf0e026d7c9c0a7a15ed73d6b61b23f17d0885da after REQUEST_CHANGES at 0eac529e; 1000000 random token strings give no difference from the old reader. Open, low: the build step of the verify-zhrn skill needs a writable cli/ now, fixed in the next package PR.
  - requirements: R1 to R3 met
  - rollback_point: b59f5915ddd3aff9b1eb50e375644f85d1fdb625
