---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=1
phase: refuse
p: refuse 1 output,unit,integration	cd cli && bun test tests/unit/paths -t 'extended glob'	cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts tests/unit/plan/guard.test.ts	cd cli && bun --bun tests/formal/paths-index/index.fc.ts && { bun --bun tests/formal/paths-index/index_broken.fc.ts; [ $? = 10 ]; }
---
---
status: active
lane: high-risk
---
# Glob refusal: refuse extended glob patterns with a clear message

## Goal
- outcome: a path glob that holds an extended glob, `!(`, `@(`, `?(`, `+(` or `*(`, is refused with one message that names the pattern; every other glob gives the answer it gave before.
- success_signal: the five forms throw `GlobError` whatever the path, and a comparison with the matcher at c06c0470 over generated globs finds no difference on the globs that are not refused.
- actors: repositories that list globs in `AGENTS.md` or `.monows/proof-policy.json`; `zhrn plan guard` and `zhrn check risk`, which read them.
- authority: the package rewrite spec of 2026-12-24, item 2 (`glob-refusal`).
- requirements:
  - R1: each of the five forms is refused with one message that names the pattern and the opener, whatever the path; the guard and the risk check fail closed on it through the `GlobError` handling they already have | acceptance: `cd cli && bun test tests/unit/paths -t 'extended glob'` | source: spec item 2
  - R2: a look-alike that is not an extended glob (a bare group, an escaped opener, an opener inside a closed bracket) and every other glob match as before | acceptance: `cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts tests/unit/plan/guard.test.ts` | source: spec item 2
  - R3: the module's property check holds and its broken variant still fails | acceptance: `cd cli && bun --bun tests/formal/paths-index/index.fc.ts && { bun --bun tests/formal/paths-index/index_broken.fc.ts; [ $? = 10 ]; }` | source: AGENTS.md § Gate Commands
- non-goals:
  - NG1: another matcher or a new dependency; that is the next change.
  - NG2: a change in `cli/src/plan` or `cli/src/check`.
  - NG3: a version bump or a release.

## Phases and Verification
- approach: one scan of the pattern, before any path is read, finds an opener outside escapes and closed brackets and throws; the extended-glob half of the matcher is then unreachable and goes with it. Rejected: throwing from inside the matcher, because the answer would then depend on the path.
- risks: the scan and the matcher disagree on where a bracket closes → compare generated globs with the base matcher, instrumented to record when it enters its extended-glob code; a repository that uses an extended glob is now refused → intended, and the message names the pattern.
- seams: existing: `globMatches`, `raiseLane`. New: none.
- constraints: no edit to the coordinator-held files.
- recovery: revert the code commit.
- phase_slug: `refuse`
  status: planned
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/paths/index.ts`, `cli/tests/unit/paths/paths.test.ts`, `cli/tests/formal/paths-index/TRIAGE.md` | avoided: every other `cli/src` folder
  - escalate_when: a glob that is not an extended glob changes its answer.
  - wave 1:
    - T1 refuse the five forms and remove the code this makes unreachable (owner: engineer, writes the surfaces only) — output: the forms throw `GlobError` — check: `cd cli && bun test tests/unit/paths -t 'extended glob'` — stop_if: a glob in use in this repository is refused
  - phase check: `cd cli && bun test tests/unit/paths -t 'extended glob'` `cd cli && bun test tests/unit/paths tests/unit/check/risk.test.ts tests/unit/plan/guard.test.ts` `cd cli && bun --bun tests/formal/paths-index/index.fc.ts && { bun --bun tests/formal/paths-index/index_broken.fc.ts; [ $? = 10 ]; }`

## Log
- 2026-12-24T12:56:14Z — refuse/T1 — start — refuse the five forms, drop the unreachable matcher code
- 2026-12-24T12:56:14Z — refuse/T1 — done — 584236 generated pairs against the c06c0470 matcher: 0 differences, and it never entered its extended-glob code on a glob that is not refused; risk-history replay 30/30
- 2026-12-25T12:23:57Z — refuse/T1 — done — fix after REQUEST_CHANGES: the opener scan is linear and follows the matcher bracket rules, the matcher refuses where the base entered extmatch, the step budget is back; 22652777 pairs (seeds 1 to 7) against c06c0470: 0 differences, 3389676 of them refused where the base did not enter its extended glob code on that path

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: none
- exact_next_action: work full phase refuse
