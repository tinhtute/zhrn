---
zhrn-plan: 1
lane: high-risk
base: a71a7fdd7949783cf99ed2ebb7314d5d085aedac rc=1
until: pr
roles: owner owner
phase: domain
a: goal 1 yes agent a71a7fdd7949783cf99ed2ebb7314d5d085aedac 81ab42833674
p: domain 1 output,unit,integration,property	bash scripts/ci/test-formal-domain.sh --clean risk	bash scripts/ci/test-formal-domain.sh --broken risk	bash scripts/ci/test-formal-domain.sh --record risk	bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/check tests/unit/paths tests/unit/plan/policy.test.ts)
a: goal 2 yes agent 52811d236deaae24584b4c88d67f57bf70d4aa89 bd4a89d1657c
p: domain 2 output,unit,integration,property	bash scripts/ci/test-formal-domain.sh --clean risk	bash scripts/ci/test-formal-domain.sh --broken risk	bash scripts/ci/test-formal-domain.sh --record risk	bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/paths tests/unit/plan/policy.test.ts)
v: domain 1 APPROVED full independent opus f184fec3efe5f3913cf713ec68dc8fe25db4a9b9 3c75112ac37b
close: f184fec3efe5f3913cf713ec68dc8fe25db4a9b9
---
# Risk domain: formal checks for the facts that send a change to a person

## Goal
- outcome: a change to `zhrn check risk` or to the `AGENTS.md` path lists must pass checks on the real code, and a copy that lets a change excuse itself is refused.
- success_signal: `test-formal-domain.sh` passes for `risk` with `--clean`, `--broken` and `--record`, and `--clean` was seen failing before the domain existed.
- actors: agents that change the risk facts or the path lists; the owner, who reads what those facts send to a person.
- authority: the owner's yes of 2026-12-26 to the `risk` domain; the zhrn autopilot rewrite spec, PR 4 R10b and T5a; the promises in `zhrn check risk --help` and `skills/stages/check/references/check-risk.md`.
- assumptions: the domain covers `cli/src/check/risk.ts` and `cli/src/paths/**` as the spec names them; the promises are the ones the help text already states; `tests/unit/check` runs in the CI job `build-test`, not as a proof here, since four of its tests fail on the machine that gates this plan, on the base commit too; this goes as far as a reviewed pull request, since the owner merges.
- requirements:
  - R1: the checks of the `risk` domain pass on the real code | acceptance: `bash scripts/ci/test-formal-domain.sh --clean risk` | source: spec PR 4 R10b, R4
  - R2: a scratch copy that reads the path lists from the change's own `AGENTS.md` fails those checks with a violation, not a crash | acceptance: `bash scripts/ci/test-formal-domain.sh --broken risk` | source: spec PR 4 R10b, R5
  - R3: the policy entry, the verify skill and the rule file name the same globs and checks | acceptance: `bash scripts/ci/test-formal-domain.sh --record risk` | source: spec PR 4 R10b, R6
  - R4: the triage report names every check, and the unit tests of the area pass | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/paths tests/unit/plan/policy.test.ts)` | source: `cli/tests/formal/_lib/CONVENTIONS.md`
- non-goals:
  - NG1: any file under `cli/src`; a defect the checks find is reported, not fixed here.
  - NG2: the `run-flow` domain, which is the next task of the same spec.
  - NG3: draft PR #474, which refuses extended globs and changes `cli/src/paths`; it is left as it is.

## Phases and Verification
- approach: the expected facts of a generated change are computed from its edits and the help text, and compared with what the real `riskFacts` prints in a throwaway repository. Rejected: comparing with the retired shell script, which would freeze its behaviour, not the promise; a model, since the facts are a pure function of one diff.
- risks: the expected facts could repeat a mistake of the code → they use no rule of `risk.ts`, and eight broken copies of `risk.ts` must each be caught by the property named beside it; generated changes could miss the interesting cases → `nonVacuous` counts them among the changes that ran.
- constraints: `--broken` changes a scratch copy only.
- recovery: revert the commits; deleting the policy entry then needs an owner decision line in a plan.
- seams: `riskFacts`, `runRisk`, `globMatches` and `pathLists`, all exported today.
- phase_slug: `domain`
  status: done
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/tests/formal/check-risk/**`, `cli/tests/formal/paths-index/**`, `.claude/skills/verify-risk/**`, `.claude/rules/risk.md`, `.monows/proof-policy.json`, `.monows/research/tla-ts/README.md`, `AGENTS.md`, `.github/workflows/cli-ci.yml` | avoided: `cli/src/**`, `cli/tests/formal/_lib/**`, `scripts/**`
  - escalate_when: a check finds a defect in the risk facts or the path lists.
  - phase check: `bash scripts/ci/test-formal-domain.sh --clean risk` `bash scripts/ci/test-formal-domain.sh --broken risk` `bash scripts/ci/test-formal-domain.sh --record risk` `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/paths tests/unit/plan/policy.test.ts)`

### Overlap
Draft PR #474 changes `cli/src/paths/index.ts` and `cli/tests/formal/paths-index/TRIAGE.md`. The two source lines the broken variants of `paths-index` replace also exist on its branch. When it lands after this plan, its gate needs the class `property` and the two commands of this domain.

## Log
- 2026-12-26T07:27:51Z — domain — decision — review of 52811d23 asked for five changes: the generator gains generated guarded paths, every CI and lockfile name, all skip spellings and a base that moved on; the version bump is checked beside other edits; verify-risk no longer claims more than the checks prove
- 2026-12-26T07:48:29Z — domain — decision — review of 10587f71 asked for one change: fixed cases now hold every path name of the help text, every manifest name and every skip spelling, so that dropping any one is caught
- 2026-12-26T08:00:39Z — domain — decision — absorb: guard .monows/proof-policy.json

## Validation
- 2026-12-26T08:00:39Z — phase `domain` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-formal-domain.sh --clean risk` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --broken risk` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --record risk` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/paths tests/unit/plan/policy.test.ts)` — exit 0
  - scope: on target — checks, records and CI of one formal domain; nothing under `cli/src`, `cli/tests/formal/_lib` or `scripts`
  - proof_classes: output, unit, integration, property
  - requirements: R1 to R4 met
  - rollback_point: a71a7fdd7949783cf99ed2ebb7314d5d085aedac
  - requests: (1) minor, `cli/tests/formal/check-risk/facts.props.ts:39` — no lockfile or test-named file sits in a subdirectory, so a match on the whole path instead of the file name passes these checks; the golden files catch at least one of the two (2) minor, `.claude/skills/verify-risk/SKILL.md:38,44,56` — "sampled", "all three" and "at most three files" do not hold for `everyNameShows`, which uses fixed changes
  - proof_gaps: `tests/unit/check` is no proof here, since four of its tests fail on this machine, on the base commit too (three use text conversion, one a signal); CI `build-test` runs them; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: f184fec3efe5f3913cf713ec68dc8fe25db4a9b9

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none (closed; the PR waits for the owner)
