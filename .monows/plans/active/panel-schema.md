---
zhrn-plan: 1
lane: high-risk
base: 4b5300f77dcdcda5906964414f095a06691f59e7 rc=1
phase: panel
p: panel 1 output,unit,property	cd cli && bun run typecheck && bun test tests/unit/check	cd cli && bun tests/unit/check/panel-base.ts 20000	test $(wc -l < cli/src/check/panel.ts) -le 360	bash scripts/ci/test-formal-pilot.sh --check-report	bash scripts/ci/test-zhrn-ts.sh --release
---
# `zhrn check panel` checks reports with Effect Schema

## Goal
- outcome: the panel report checks use Effect Schema in place of zhrn's own JSON and shape code, with far fewer lines and the same verdicts
- success_signal: `cd cli && bun tests/unit/check/panel-base.ts 20000` finds no difference from the base panel except the reason texts listed under R3
- actors: agents and people who run `zhrn check panel` and read its JSON
- authority: coordinator brief 2026-12-24; `skills/stages/check/references/check-review.md` § Multi-model panel
- requirements:
  - R1: `cli/src/check/panel.ts` is clearly shorter: 617 lines before, at most 360 after | acceptance: `test $(wc -l < cli/src/check/panel.ts) -le 360` | source: coordinator brief 2026-12-24
  - R2: verdict, stdout and exit code equal the base panel's on the 11 goldens and on generated reports, and a broken schema is caught | acceptance: `cd cli && bun tests/unit/check/panel-base.ts 20000` | source: coordinator brief 2026-12-24
  - R3: only these reason texts on stdout change | acceptance: the same command, whose REWORDED table holds this list | source: coordinator brief 2026-12-24
    - `status: <value>` when status is absent or not text → `bad report: Missing key at ["status"]` or `bad report: Expected string at ["status"]`; `status: timeout` and other text stay
    - `tokens missing` → `bad report: Missing key at ["tokens"]`, `bad report: Expected bigint | boolean at ["tokens"]` or `bad report: Expected a value greater than or equal to 0n at ["tokens"]`
    - `bad finding` → `bad report: Missing key at ["axis"] in finding N`, `bad report: Expected "Spec" | "Standards" at ["axis"] in finding N`, and for severity the same two forms with `"critical" | "major" | "minor"`
    - `finding without file or requirement` → `bad report: Expected a file, or a req_id on the Spec axis in finding N`
  - R4: Effect is pinned exactly, its MIT notice is kept, and in the split release build no command but `check panel` loads it | acceptance: `cd cli && bun test tests/unit/check` | source: coordinator brief 2026-12-24
- non-goals:
  - NG1: any other `cli/src` file, a version bump or a release
  - NG2: new exit codes: a report whose findings cannot be read still exits 3, as at the base
  - NG3: stderr text, which changes in two ways: the `error:` line of an exit 3, and usage errors, which now put a value in plain single quotes with no Python escapes

## Phases and Verification
- approach: every string and number in the report gets a one-letter tag, so `JSON.parse` and `JSON.stringify` keep number spelling and key order; Effect Schema checks the untagged value, and the report prints as written. Rejected: printing the decoded value, which drops extra keys and reorders them.
- risks: a malformed report gets another verdict → the schemas run in the base's order and the differential compares them; Effect slows every start → a test breaks every Effect module in a split release binary and runs the other commands.
- seams: existing: `panel()`, the 11 goldens, `release.ts --print-build-args`, `cli/tests/formal/check-panel`. New: `cli/tests/unit/check/panel-base.ts`.
- constraints: the base panel is read from git, never copied into the tree; the dependency is its own first commit.
- recovery: revert the panel commit; the dependency commit can stay.
- phase_slug: `panel`
  status: in-progress
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/check/panel.ts`, `cli/tests/unit/check/**`, `cli/tests/formal/check-panel/**`, `.monows/research/tla-ts/README.md`, `cli/package.json`, `cli/bun.lock`, `cli/NOTICE.md` | avoided: other `cli/src/**`, `.github/workflows/**`, `AGENTS.md`
  - escalate_when: a verdict, exit code or stdout byte differs outside the R3 list.
  - wave 1:
    - T1 dependency, rewrite and tests (owner: engineer, writes the surfaces only) — output: the differential and unit tests pass — check: `cd cli && bun tests/unit/check/panel-base.ts 20000` — stop_if: panel.ts is not clearly shorter
  - phase check: `cd cli && bun run typecheck && bun test tests/unit/check` `cd cli && bun tests/unit/check/panel-base.ts 20000` `test $(wc -l < cli/src/check/panel.ts) -le 360` `bash scripts/ci/test-formal-pilot.sh --check-report` `bash scripts/ci/test-zhrn-ts.sh --release`

## Log
- 2026-12-25T12:23:55Z — panel — decision — NOTICE.md now ships in every release archive (coordinator follow-up; adds cli/scripts/release.ts and scripts/ci/test-install-zhrn.sh to the surfaces): the installers of cli/v0.41.0 to cli/v0.49.0 each installed the new darwin_arm64 archive and left only zhrn

## Validation

## Current State and Next Action
- active_phase: panel
- lifecycle_status: active
- blockers: none
- open_items: none
- exact_next_action: check gate phase panel
