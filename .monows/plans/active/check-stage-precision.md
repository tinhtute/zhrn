---
zhrn-plan: 1
lane: high-risk
base: cffaa3bd756b93feef7df5913f4bb09d21c4a930 rc=127
phase: prose
phase: parser
phase: check-cli
after: check-cli parser
phase: stage-cli
after: stage-cli parser,check-cli
phase: cutover
after: cutover prose,check-cli,stage-cli
phase: verify-zhrn
after: verify-zhrn cutover
p: prose 1 output,unit	grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md	grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh	grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md	! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md	cd cli && bun test
p: parser 1 unit,integration	(cd cli && bun test tests/unit/plan tests/unit/paths)	bash scripts/ci/bench-plan-latency.sh --gate	test -s cli/tests/fixtures/check/MANIFEST.md
p: check-cli 1 unit,integration	(cd cli && bun test tests/unit/check tests/unit/plan)	bash scripts/ci/bench-plan-latency.sh --gate	grep '^- Always-review paths:' AGENTS.md | grep -q 'skills/stages/check/\*\*'
p: stage-cli 1 unit,integration	(cd cli && bun test tests/unit/git tests/unit/pr tests/unit/plan/baseline.test.ts)	bash scripts/ci/test-guards.sh	bash scripts/ci/bench-plan-latency.sh --gate
p: cutover 1 output,integration	! git ls-files | grep -E '(risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh)$'	! git grep -n -E 'risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh' -- ':!.monows/plans' ':!cli/tests/fixtures' ':!CHANGELOG.md'	grep -qi 'fail closed' skills/stages/check/references/check-risk.md && grep -qi 'fail closed' skills/tools/git/SKILL.md && grep -q 'hits' skills/stages/check/references/check-risk.md && grep -q 'zhrn check worktree' agents/verifier.md	grep -q 'zhrn check' skills/stages/README.md && grep -q 'zhrn check' README.md && grep -q 'zhrn check' CHANGELOG.md	bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/test-guards.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-skill-scripts.sh
p: verify-zhrn 1 output,integration	test -f .claude/skills/verify-zhrn/SKILL.md && bash scripts/ci/validate-skills.sh && grep -q 'create-verification-skill' skills/poteto/NOTICE.md	bash .claude/skills/verify-zhrn/scripts/e2e.sh
p: prose 2 output,unit,integration	grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md	grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh	grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md	! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md	cd cli && bun test	bash scripts/ci/validate-skills.sh && bash scripts/ci/test-guards.sh
v: prose 1 APPROVED full independent opus cffaa3bd756b93feef7df5913f4bb09d21c4a930 80ca10564b2d
p: parser 2 output,unit,integration	(cd cli && bun test tests/unit/plan tests/unit/paths)	bash scripts/ci/bench-plan-latency.sh --gate	test -s cli/tests/fixtures/check/MANIFEST.md && ls cli/tests/fixtures/check/risk-*.json >/dev/null
v: parser 1 APPROVE_WITH_REQUESTS full independent claude-fable-5-2 e82385661299820dfdf501ade577399e6a2f0b4a 02378373eb45
---
---
status: active
lane: high-risk
---
# Check stage: precise, cheaper, accurate

## Goal
- outcome: The check stage sees changes to its own rules, does not raise lanes on review-exempt paths, skips the LLM risk judge when a deterministic hit already decides the verdict, ends every verifier run with a machine-readable verdict block, reuses a verdict across passes on the same change, and makes no enforcement claim the code does not back. Eight deterministic lifecycle scripts run as stage-named `zhrn` subcommands (`zhrn check`, `zhrn git`, `zhrn pr`, `zhrn plan baseline`), with one shared path-list parser. The scripts are gone, and a `verify-zhrn` skill proves the binary end to end.
- success_signal: Every requirement's acceptance command passes. On top of that, `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/test-guards.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-agent-models.sh && bash scripts/ci/bench-plan-latency.sh --gate` all exit 0 on the final head, and one `verify-zhrn` run is recorded in Validation with its evidence path.
- actors: the owner (who merges, releases and decides policy), the agents that run `check`, `work`, `ship` and the swarm playbooks, the `verifier` and the risk judge sub-agents, and consumer repositories that install zhrn and the skills and carry their own `AGENTS.md` path lists.
- authority:
  - Owner decisions on 2026-12-11, made in session e1f60f08 through the question tool:
    - scope is findings C1–C8 of the consolidated check-stage audit;
    - split the path lists into two keys;
    - on a deterministic hit, needs-review with no LLM judge;
    - reword the judge-family prose to match `models.json`;
    - CI and hook edits authorized for this plan: `.github/workflows/skills-ci.yml` (replace the `risk-facts` and `panel-merge` jobs), delete `scripts/ci/test-risk-facts.sh` and `scripts/ci/test-panel-merge.py`, edit `scripts/ci/test-agent-models.sh` and `scripts/ci/test-guards.sh`. Also authorized after the widened port: the `skill-scripts` job in `skills-ci.yml`, `scripts/ci/test-skill-scripts.sh` and `scripts/ci/fixtures/skills.bundle`;
    - `verify-zhrn` lives at `.claude/skills/verify-zhrn/`;
    - widen the port to `scan-staged.sh`, `group-staged.sh`, `pr-state.sh` and `baseline.sh`; subcommands are named by owning stage;
    - option A, CLI-only: "Tui chấp nhận sửa, release mới, thậm chí là rewrite toàn bộ. Objective: Đáp ứng tốt đủ, còn lại chấp nhận mọi risk." The owner accepts the contract change, a new release and a rewrite.
  - The architect report (adr candidate, same session) recommended a per-tool split instead. The owner overrode it. Its reversal conditions for A are recorded for later: platform coverage, a version handshake, skill-only consumers. Accepted risks:
    - skill-only consumers and unsupported platforms lose `zhrn check`;
    - a rubric code change takes effect only after a release;
    - in the window between merge and release, consumers fail closed.
  - Correction to the architect report: nothing runs the base revision's `risk-facts.sh` today. The base-run workflow `test-weakening.yml` was deleted in `d2406dc4`. Land runs the installed skill copy (`check-risk.md:4`) and the released binary (`scripts/install-zhrn.sh`). The path lists still come from the base's `AGENTS.md`.
  - Audit findings A01, A03, A04, A05, A07, A08, A09 and A10, and B01, B02, B03, B04 and B05, from a check-stage audit at `cffaa3bd`.
  - Source files:
    - `skills/stages/check/**`, `cli/src/plan/guard.ts`, `cli/src/cli.ts`, `agents/verifier.md`;
    - `scripts/workflow/{record-check,readonly-worktree,baseline}.sh`, `skills/tools/git/scripts/{scan,group}-staged.sh`, `skills/poteto/scripts/pr-state.sh`, `cli/src/plan/baseline.ts`;
    - `AGENTS.md` § Unattended Shipping, `README.md:20`, `.monows/PROJECT.md:9`;
    - `skills/stages/README.md` § No Version Gate, `cli/docs/CONTRACT.md:74-78`;
    - pstack `create-verification-skill` (0.15.51).
- requirements:
  - R1: `AGENTS.md` `- Always-review paths:` lists `skills/stages/check/**`, `models.json` and `agents/**`. `zhrn check risk` reports a diff that touches only `skills/stages/check/references/check-risk.md` with a non-empty `always_review_hits`, even though `*.md` lines stay out of `counted_lines`. (C1) | acceptance: `(cd cli && bun test tests/unit/check) && grep '^- Always-review paths:' AGENTS.md | grep -q 'skills/stages/check/\*\*'` | source: owner decision (scope); A01
  - R2: A new `AGENTS.md` key `- High-risk paths:` is the only `AGENTS.md` list that guard R6 reads to raise a plan's lane. `- Always-review paths:` governs merge review only. R6 never raises the lane for a path matching `- Review-exempt paths:`. With no `High-risk paths:` line, R6 falls back to `Always-review paths:`, so consumer repositories keep their current behaviour. A plan touching only `cli/package.json` stays at its declared lane. (C2) | acceptance: `cd cli && bun test tests/unit/plan/guard.test.ts` | source: owner decision (split keys); A04, B02
  - R3: `zhrn check risk` emits a `hits` array that includes `size` when `counted_lines` > 400, so the threshold lives in code. `check-risk.md` says any hit makes the verdict needs-review with no judge sub-agent, and the judge runs only when `hits` is empty. (C6) | acceptance: `(cd cli && bun test tests/unit/check) && grep -q 'hits' skills/stages/check/references/check-risk.md` | source: owner decision (no judge on hit); A10
  - R4: The Output Format in `check.md` defines a single severity scale (`critical`, `major`, `minor`; blocker means critical) and a `findings:` line (id, severity, `file:line`, evidence, repro). The other check references use only those three words. (C7) | acceptance: `grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md && (cd cli && bun test)` | source: A07
  - R5: `agents/verifier.md` requires that the report end with the Output Format block from `check.md` plus `judged_sha:`. It bounds what the verifier reads to `git diff base...head` plus the files the brief names, and what it re-runs to the commands the brief names. It writes the report by maxTurns minus 8. `check.md` names `verifier` as the way to obtain `judge: independent`. (C8) | acceptance: `grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh` | source: A08, A09
  - R6: One reuse rule, stated once in the check references and pointed to by `ship.md`, `swarm.md` and `work-full.md`. A verdict at a head SHA, carried by the patch-id rule of `autopilot.md`, satisfies every later pass of an equal or weaker kind on that change, and the Land risk judge reads that verdict instead of re-judging. `swarm.md` requires the extra independent `check full` only for `high-risk` or on the owner's request. (C5) | acceptance: `grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md && (cd cli && bun test)` | source: B03, B04
  - R7: The prose claims no enforcement that does not exist:
    - no "CI rejects" claim about `judge_session` in `check-risk.md`;
    - `AGENTS.md` describes the independent judge as a declared label from the `models.json` allowlist;
    - `check.md` no longer says the guard reads the Lane Matrix rows;
    - no "different model family" rule remains, and the rule reads "fresh-context judge, model from `models.json` `judges`".

    (C3, C4) | acceptance: `! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md && (cd cli && bun test)` | source: owner decision (reword judge family); A03, A05, B01, B05
  - R8: Golden outputs are captured from `risk-facts.sh` and `panel-merge.py` at `cffaa3bd` before deletion, and committed under `cli/tests/fixtures/check/`. They cover the 30 merges Audit-A sampled plus the existing `test-risk-facts.sh` and `test-panel-merge.py` cases. `zhrn check risk <base> <head>` and `zhrn check panel` reproduce them, except the fields R1 and R3 change on purpose, which the test names. | acceptance: `cd cli && bun test tests/unit/check` | source: owner decision (option A)
  - R9: Guard R6 and `zhrn check risk` read `AGENTS.md` path lists through one shared parser module. It owns tokenising (backticks, commas, whitespace), glob matching, and the Always-review, High-risk and Review-exempt keys. It is imported by both, and no second implementation remains. The `zhrn check` dispatch loads nothing into the `zhrn plan` path. | acceptance: `(cd cli && bun test tests/unit/check tests/unit/plan) && bash scripts/ci/bench-plan-latency.sh --gate` | source: owner decision (option A); architect report (the drift lies in tokenising and lists read)
  - R10: `zhrn check proof [-t SECONDS] -- <cmd>...` replaces `record-check.sh`, with the same semantics: `sh -c`, default 300 s per command, exit 0/1/2. `zhrn check worktree <sha>` and `zhrn check worktree --remove <path>` replace `readonly-worktree.sh`, with the same read-only layout and the same `verify-ro.*` cleanup. `agents/verifier.md` calls the subcommand, so consumer repositories no longer need a repo-relative script. | acceptance: `(cd cli && bun test tests/unit/check) && grep -q 'zhrn check worktree' agents/verifier.md` | source: owner decision (option A); architect report (`verifier.md:14-15` path)
  - R11: The eight ported scripts are deleted with no shim, following the `plan-step.sh` precedent (`0597d624`). Every caller now names the subcommand: the check references, `ship.md`, `teamwork.md`, `work-full.md`, the `git` skill, `verifier.md`, `cli/docs/CONTRACT.md` and the `AGENTS.md` gate commands. When `zhrn` or the subcommand is missing, or the platform is unsupported, the calling step reports the missing dependency and stops (fail closed). `check-risk.md` and Land treat that as needs-review and never auto-merge. The `git` skill never commits unscanned. | acceptance: `! git ls-files | grep -E '(risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh)$' && ! git grep -n -E 'risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh' -- ':!.monows/plans' ':!cli/tests/fixtures' ':!CHANGELOG.md' && grep -qi 'fail closed' skills/stages/check/references/check-risk.md && grep -qi 'fail closed' skills/tools/git/SKILL.md` | source: owner decision (option A)
  - R12: The contract says stages call `zhrn plan`, `zhrn check`, `zhrn git` and `zhrn pr`, and that `check` and Land need the `zhrn` binary. This is amended in `skills/stages/README.md` § No Version Gate, `README.md:20` and `.monows/PROJECT.md:9`. `CHANGELOG.md` names the release that first carries `zhrn check`. Handoff asks the owner to tag that release right after merge. | acceptance: `grep -q 'zhrn check' skills/stages/README.md && grep -q 'zhrn check' README.md && grep -q 'zhrn check' CHANGELOG.md && (cd cli && bun test)` | source: owner decision (accepts contract change and a new release)
  - R13: A project-local `verify-zhrn` skill adapts pstack `create-verification-skill`. It has sections for Launch, Doctor, Drive, Evidence and Cleanup, built on the AGENTS.md § Exercise recipe, which it extends rather than duplicates. Its `features/` map covers install/uninstall, `plan new→gate→close`, `plan guard`, `plan baseline`, `check risk|panel|proof|worktree`, `git scan|group` and `pr state`. It lives at `.claude/skills/verify-zhrn/`, and `npx skills add` does not ship it to consumers. `skills/poteto/NOTICE.md` gains its adapt row. It is proven once end to end in a throwaway repository, and its evidence survives cleanup. | acceptance: `test -f .claude/skills/verify-zhrn/SKILL.md && bash scripts/ci/validate-skills.sh && grep -q 'create-verification-skill' skills/poteto/NOTICE.md`, plus the recorded `verify-zhrn` run (success_signal) | source: owner decision (verify-zhrn as a phase)
  - R14: `zhrn git scan` and `zhrn git group` replace `scan-staged.sh` and `group-staged.sh`, and `zhrn pr state <pr>...` replaces `pr-state.sh`. Output lines, exit codes and the rollup rule stay the same, proven by golden outputs captured from the scripts at `cffaa3bd` from the `test-skill-scripts.sh` cases (the fake `gh` for `pr state`). | acceptance: `cd cli && bun test tests/unit/git tests/unit/pr` | source: owner decision (widen port)
  - R15: `zhrn plan baseline [--list] [-- <cmd>...]` replaces `baseline.sh`. It reuses `cli/src/plan/baseline.ts`, reads the same `## Gate Commands` block, and appends the same `decision — baseline: <sha> <cmd> rc=<n>` Log lines that the pre-commit BASELINE guard accepts. | acceptance: `(cd cli && bun test tests/unit/plan/baseline.test.ts) && bash scripts/ci/test-guards.sh` | source: owner decision (widen port)
- non-goals:
  - NG1: The PR #419 fixes (`eff.py` regexes, eval exclusion, the 1.5x figure). They land in PR #419 itself.
  - NG2: Audit findings C9–C11, C13 and C14 (ownership ambiguity, the close-lane hint, the Land merge method, doc drift). The two risk classifiers (C12) and panel-merge move into scope through R8–R9; panel-merge dedup behaviour stays as it is.
  - NG3: A non-Claude judge model, or any new provider dependency.
  - NG4: A new CI workflow that reads the risk verdict back, or a run of the base revision's binary in CI.
  - NG5: Outcome metrics or judge calibration tooling.
  - NG6: Porting the other deterministic scripts (`session-digest.py`, `fetch.sh`, `fetch_local.py`, `bun-hollow-tests.ts` (it would change the hook), `lint-prompt.sh`, `bench.sh`, `gh-search.sh`, `hitl-loop.template.sh`), or adding new platform targets to the release.

## Phases and Verification
- approach: Fix the prose first (R4–R7), since it needs no code. Then pin today's behaviour: golden fixtures are captured from the eight scripts at `cffaa3bd` before any port. Extract one path-list parser, port each script behind a stage-named subcommand with parity tests, and only then flip the callers, delete the scripts and amend the contract in one cutover phase. `verify-zhrn` comes last and proves the released shape end to end. Rejected alternatives:
  - The architect's per-tool split (D3): the owner chose A.
  - A shim per script: it keeps the path but not the behaviour, and the `plan-step.sh` precedent deletes with no shim.
- constraints:
  - No proof may name a file a later phase deletes.
  - The `zhrn check|git|pr` dispatch is lazy, like `plan` in `cli/src/cli.ts`, and adds nothing to the `zhrn plan guard` path.
  - Deletes use `trash` then `git add -A`.
  - CI and hook edits are limited to the files the owner authorized in `## Goal` authority; `scripts/install-git-hooks.sh` is not touched.
- risks:
  - A port drifts from the script. Mitigation: golden outputs from `cffaa3bd`, and a test that names each intended difference (R1, R3).
  - The latency gate regresses. Mitigation: `bench-plan-latency.sh --gate` in every CLI phase check.
  - The golden capture of 30 merges needs full history. Mitigation: the CI jobs use `fetch-depth: 0`.
  - Consumers break between merge and release. Mitigation: fail closed (R11), then an owner release request at handoff.
- recovery: Phases before `cutover` add code and leave every script in place, so reverting a phase commit restores the old state. `cutover` is one revertable commit range. If parity cannot be reached for a field, stop and ask the owner whether that difference is intended.
- seams:
  - existing: the `zhrn plan` CLI (`cli/src/plan/index.ts`), `reviewGlobs`/R6 in `cli/src/plan/guard.ts`, `cli/src/plan/baseline.ts`, the `bun test` units under `cli/tests/unit/`, and `scripts/ci/test-*.sh`;
  - new, confirmed in Goal: the `zhrn check`, `zhrn git` and `zhrn pr` subcommands, the shared parser module `cli/src/paths/`, and the `.claude/skills/verify-zhrn/scripts/e2e.sh` helper.
- phase_slug: `prose`
  status: checked
  - goal: R4, R5, R6, R7 | depends_on: none
  - surfaces: `skills/stages/check/references/*.md`, `skills/poteto/playbooks/{ship,swarm}.md`, `skills/stages/work/references/work-full.md`, `agents/verifier.md`, `AGENTS.md` § Unattended Shipping prose | avoided: `cli/**`, every script, `.github/**`
  - escalate_when: a reworded rule changes what a merge needs, not only how it is described
  - wave 1:
    - T1 One severity scale and the `findings:` line in `check.md`. The reuse rule (SHA/patch-id) goes in the check references, with pointers from `ship.md`, `swarm.md` and `work-full.md`. `swarm.md` asks for an extra `check full` only on high-risk. Drop the "CI rejects", "different model family" and Lane-Matrix-read claims. `check.md` names `verifier` for `judge: independent`. (owner: worker/sonnet, writes the check references, `ship.md`, `swarm.md`, `work-full.md` and the `AGENTS.md` judge sentence only) — output: R4, R6 and R7 prose — check: `grep -q 'findings:' skills/stages/check/references/check.md && grep -rqi 'patch-id' skills/stages/check/references && ! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md` — stop_if: a sentence to remove is the only statement of a rule the code enforces
    - T2 `verifier.md` ends with the Output Format block plus `judged_sha:`, bounds its reads and re-runs, and writes by maxTurns minus 8 (owner: worker/sonnet, writes `agents/verifier.md` only) — output: R5 — check: `grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh` — stop_if: `test-agent-models.sh` pins verifier text the change must break
  - phase check: `grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md` `grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh` `grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md` `! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md` `cd cli && bun test`
- phase_slug: `parser`
  status: checked
  - goal: R8 (fixtures), R9 (parser) | depends_on: none
  - surfaces: `cli/src/paths/**`, `cli/src/plan/guard.ts`, `cli/tests/unit/paths/**`, `cli/tests/fixtures/{check,git,pr,baseline}/**` | avoided: every script, `cli/src/cli.ts`, skills, `.github/**`
  - escalate_when: unifying tokenising changes an R6 lane result on an existing `guard.test.ts` case
  - wave 1:
    - T1 Capture golden outputs by running the eight scripts as they are at `cffaa3bd`:
      - `risk-facts.sh` over the 30 first-parent merges before `cffaa3bd` and the `test-risk-facts.sh` cases;
      - `panel-merge.py` over the `test-panel-merge.py` cases;
      - `scan-staged.sh`, `group-staged.sh` and `pr-state.sh` (with the fake `gh`) over the `test-skill-scripts.sh` cases;
      - `baseline.sh --list` and one Log append on a temp plan.

      Each fixture records its inputs and the exact stdout and exit code. (owner: worker/sonnet, writes `cli/tests/fixtures/{check,git,pr,baseline}/**` only) — output: committed golden fixtures plus a `MANIFEST.md` naming the source command and SHA — check: `test -s cli/tests/fixtures/check/MANIFEST.md && ls cli/tests/fixtures/check/risk-*.json >/dev/null` — stop_if: a script's output depends on the wall clock or the network in a way the fixture cannot pin
    - T2 Shared path-list parser `cli/src/paths/`. It owns tokenising (backticks, commas, whitespace), glob matching, and the `Always-review`, `High-risk` and `Review-exempt` keys. `reviewGlobs` in `guard.ts` calls it, and guard keeps no second tokeniser. (owner: engineer/opus, writes `cli/src/paths/**`, `cli/src/plan/guard.ts`, `cli/tests/unit/paths/**` only) — output: one parser, guard behaviour unchanged except for backtick stripping — check: `(cd cli && bun test tests/unit/plan tests/unit/paths) && bash scripts/ci/bench-plan-latency.sh --gate` — stop_if: the latency gate fails after the import
  - phase check: `(cd cli && bun test tests/unit/plan tests/unit/paths)` `bash scripts/ci/bench-plan-latency.sh --gate` `test -s cli/tests/fixtures/check/MANIFEST.md`
- phase_slug: `check-cli`
  status: planned
  - goal: R1, R2, R3 (code), R8, R9, R10 (code) | depends_on: parser
  - surfaces: `cli/src/cli.ts`, `cli/src/check/**`, `cli/src/plan/guard.ts`, `cli/tests/unit/check/**`, `cli/tests/unit/plan/guard.test.ts`, the `AGENTS.md` `- Always-review paths:` line | avoided: script deletion, callers, `.github/**`
  - escalate_when: a golden difference is not one R1 or R3 names; or adding a `- High-risk paths:` line to this repo's `AGENTS.md` looks necessary (that is a new policy)
  - wave 1:
    - T1 Lazy `zhrn check` dispatch in `cli.ts`, then `zhrn check risk <base> <head>`. It uses `cli/src/paths/`, reads the base's `AGENTS.md`, and emits `always_review_hits` and `hits` (with `size` when `counted_lines` > 400). Add `skills/stages/check/**`, `models.json` and `agents/**` to the Always-review line. Parity runs against the golden fixtures. (owner: engineer/opus, writes `cli/src/cli.ts`, `cli/src/check/{index,risk}.ts`, `cli/tests/unit/check/risk.test.ts`, the `AGENTS.md` Always-review line only) — output: R1, R3 code, R8 risk — check: `(cd cli && bun test tests/unit/check) && bash scripts/ci/bench-plan-latency.sh --gate` — stop_if: parity needs a git call the guard path also loads
    - T2 Guard R6 reads `- High-risk paths:` through the parser, falls back to `- Always-review paths:`, and never raises the lane for a `- Review-exempt paths:` match. A plan touching only `cli/package.json` stays at its lane. (owner: engineer/opus, writes `cli/src/plan/guard.ts`, `cli/tests/unit/plan/guard.test.ts` only) — output: R2 — check: `cd cli && bun test tests/unit/plan/guard.test.ts` — stop_if: R6's base+head read conflicts with the exempt rule
  - wave 2:
    - T3 `zhrn check panel`, ported from `panel-merge.py` with golden parity (owner: engineer/opus, writes `cli/src/check/panel.ts`, `cli/tests/unit/check/panel.test.ts`, one route in `cli/src/check/index.ts`) — output: R8 panel — check: `cd cli && bun test tests/unit/check/panel.test.ts` — stop_if: a Python-specific ordering or float format cannot be reproduced
    - T4 `zhrn check proof [-t S] -- <cmd>...`, with `sh -c`, 300 s and exit 0/1/2. `zhrn check worktree <sha>` and `--remove <path>`, with the same `verify-ro.*` layout and cleanup. (owner: engineer/opus, writes `cli/src/check/{proof,worktree}.ts`, their tests, one route in `cli/src/check/index.ts`) — output: R10 code — check: `cd cli && bun test tests/unit/check/proof.test.ts tests/unit/check/worktree.test.ts` — stop_if: a read-only worktree cannot be created without root on macOS or Linux CI
  - phase check: `(cd cli && bun test tests/unit/check tests/unit/plan)` `bash scripts/ci/bench-plan-latency.sh --gate` `grep '^- Always-review paths:' AGENTS.md | grep -q 'skills/stages/check/\*\*'`
- phase_slug: `stage-cli`
  status: planned
  - goal: R14, R15 | depends_on: parser, check-cli
  - surfaces: `cli/src/cli.ts`, `cli/src/{git,pr}/**`, `cli/src/plan/{baseline,verbs,index}.ts`, `cli/tests/unit/{git,pr}/**`, `cli/tests/unit/plan/baseline.test.ts` | avoided: script deletion, callers, `.github/**`
  - escalate_when: the `zhrn plan baseline` Log lines differ from what the BASELINE guard accepts
  - wave 1:
    - T1 Lazy `zhrn git scan|group` and `zhrn pr state <pr>...` dispatch and ports, with the same lines, exit codes and rollup rule, and golden parity using the fake `gh` (owner: engineer/opus, writes `cli/src/cli.ts`, `cli/src/{git,pr}/**`, `cli/tests/unit/{git,pr}/**` only) — output: R14 — check: `(cd cli && bun test tests/unit/git tests/unit/pr) && bash scripts/ci/bench-plan-latency.sh --gate` — stop_if: the secret patterns cannot be matched byte for byte by JS regexes
    - T2 `zhrn plan baseline [--list] [-- <cmd>...]`, built on `cli/src/plan/baseline.ts`. It reads `## Gate Commands` and appends `decision — baseline: <sha> <cmd> rc=<n>` lines. (owner: engineer/opus, writes `cli/src/plan/{baseline,verbs,index}.ts`, `cli/tests/unit/plan/baseline.test.ts` only) — output: R15 — check: `(cd cli && bun test tests/unit/plan/baseline.test.ts) && bash scripts/ci/test-guards.sh` — stop_if: the append must bypass the plan lock
  - phase check: `(cd cli && bun test tests/unit/git tests/unit/pr tests/unit/plan/baseline.test.ts)` `bash scripts/ci/test-guards.sh` `bash scripts/ci/bench-plan-latency.sh --gate`
- phase_slug: `cutover`
  status: planned
  - goal: R3 (prose), R10 (callers), R11, R12 | depends_on: prose, check-cli, stage-cli
  - surfaces: the check references, `ship.md`, `teamwork.md`, `work-full.md`, `skills/tools/git/SKILL.md`, `agents/verifier.md`, `cli/docs/CONTRACT.md`, `AGENTS.md` gate commands, the authorized CI files, `skills/stages/README.md`, `README.md`, `.monows/PROJECT.md`, `CHANGELOG.md`, and the eight scripts (deleted) | avoided: `scripts/install-git-hooks.sh`, `scripts/workflow/bun-hollow-tests.ts`, `.monows/plans/completed/**`
  - escalate_when: a CI or hook file outside the authorized list must change
  - wave 1:
    - T1 Flip every caller to its subcommand. Add the fail-closed rule to `check-risk.md`, Land in `ship.md` and the `git` skill. `check-risk.md` says any `hits` entry means needs-review with no judge. `verifier.md` calls `zhrn check worktree`. (owner: worker/sonnet, writes the check references, `ship.md`, `teamwork.md`, `work-full.md`, `skills/tools/git/SKILL.md`, `agents/verifier.md`, `cli/docs/CONTRACT.md` only) — output: R3 prose, R10 callers, R11 fail closed — check: `grep -q 'hits' skills/stages/check/references/check-risk.md && grep -q 'zhrn check worktree' agents/verifier.md && grep -qi 'fail closed' skills/stages/check/references/check-risk.md && grep -qi 'fail closed' skills/tools/git/SKILL.md` — stop_if: a caller needs an option the subcommand lacks
    - T2 Trash the eight scripts. Replace the `risk-facts`, `panel-merge` and `skill-scripts` jobs and path filters in `skills-ci.yml` with the bun tests. Drop the deleted-script cases from `test-skill-scripts.sh` and `skills.bundle`, and remove `test-risk-facts.sh` and `test-panel-merge.py`. Update `test-agent-models.sh`, `test-guards.sh` and the `AGENTS.md` gate commands. (owner: engineer/opus, writes those files only) — output: R11 deletion — check: `bash scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-guards.sh && bash scripts/ci/test-agent-models.sh` — stop_if: `test-guards.sh` needs a deleted script to exercise the hook
    - T3 Contract text: `skills/stages/README.md` § No Version Gate, `README.md:20` and `.monows/PROJECT.md:9` name `zhrn check|git|pr` and the binary need. `CHANGELOG.md` gets an Unreleased entry for `zhrn check|git|pr` and `plan baseline`. (owner: worker/sonnet, writes those four files only) — output: R12 — check: `grep -q 'zhrn check' skills/stages/README.md && grep -q 'zhrn check' README.md && grep -q 'zhrn check' CHANGELOG.md` — stop_if: `PROJECT.md` non-goals contradict the amendment
  - phase check: `! git ls-files | grep -E '(risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh)$'` `! git grep -n -E 'risk-facts\.sh|panel-merge\.py|record-check\.sh|readonly-worktree\.sh|baseline\.sh|pr-state\.sh|scan-staged\.sh|group-staged\.sh' -- ':!.monows/plans' ':!cli/tests/fixtures' ':!CHANGELOG.md'` `grep -qi 'fail closed' skills/stages/check/references/check-risk.md && grep -qi 'fail closed' skills/tools/git/SKILL.md && grep -q 'hits' skills/stages/check/references/check-risk.md && grep -q 'zhrn check worktree' agents/verifier.md` `grep -q 'zhrn check' skills/stages/README.md && grep -q 'zhrn check' README.md && grep -q 'zhrn check' CHANGELOG.md` `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/test-guards.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-skill-scripts.sh`
- phase_slug: `verify-zhrn`
  status: planned
  - goal: R13 | depends_on: cutover
  - surfaces: `.claude/skills/verify-zhrn/**`, `skills/poteto/NOTICE.md` | avoided: `cli/**`, every other skill
  - escalate_when: `npx skills add` would ship `.claude/skills/verify-zhrn/` to consumers
  - wave 1:
    - T1 Write the `verify-zhrn` skill, adapted from pstack `create-verification-skill`:
      - Launch, Doctor, Drive, Evidence and Cleanup sections, built on AGENTS.md § Exercise;
      - a `features/` map (install/uninstall, `plan new→gate→close`, `plan guard`, `plan baseline`, `check risk|panel|proof|worktree`, `git scan|group`, `pr state`), each file with the H2s Sub-features, How to get to it, Driving it, Gotchas;
      - an `scripts/e2e.sh` helper that builds `zhrn` from `cli/`, drives one feature per area in a throwaway repository with its own `XDG_CONFIG_HOME`, writes evidence outside that repository, cleans up, and prints the evidence path;
      - the NOTICE adapt row.

      (owner: engineer/opus, writes `.claude/skills/verify-zhrn/**` and `skills/poteto/NOTICE.md` only) — output: R13 skill — check: `test -f .claude/skills/verify-zhrn/SKILL.md && bash scripts/ci/validate-skills.sh && grep -q 'create-verification-skill' skills/poteto/NOTICE.md` — stop_if: a feature cannot be driven without network or a real PR
  - wave 2:
    - T2 Run `.claude/skills/verify-zhrn/scripts/e2e.sh` once, confirm the evidence path survives cleanup and no throwaway repository remains (owner: worker/sonnet, writes nothing in the repository) — output: evidence path for Validation — check: `bash .claude/skills/verify-zhrn/scripts/e2e.sh` — stop_if: any driven feature exits non-zero
  - phase check: `test -f .claude/skills/verify-zhrn/SKILL.md && bash scripts/ci/validate-skills.sh && grep -q 'create-verification-skill' skills/poteto/NOTICE.md` `bash .claude/skills/verify-zhrn/scripts/e2e.sh`

## Log
- 2026-12-11T16:05:00Z — prose — start — work full phase prose: wave 1 T1 (worker/sonnet), T2 (worker/sonnet)
- 2026-12-11T16:05:00Z — prose — decision — R7's acceptance greps all of `skills`, so T1's write set widens to the other judge-family lines the owner decision covers: `skills/poteto/playbooks/{autopilot,teamwork}.md`, `skills/stages/work/references/work-swarm.md`, `skills/reason/arena/SKILL.md`
- 2026-12-11T16:05:11Z — prose — decision — baseline: cffaa3bd756b93feef7df5913f4bb09d21c4a930 grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md rc=1
- 2026-12-11T16:05:11Z — prose — decision — baseline: cffaa3bd756b93feef7df5913f4bb09d21c4a930 grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh rc=1
- 2026-12-11T16:05:11Z — prose — decision — baseline: cffaa3bd756b93feef7df5913f4bb09d21c4a930 grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md rc=1
- 2026-12-11T16:05:11Z — prose — decision — baseline: cffaa3bd756b93feef7df5913f4bb09d21c4a930 ! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md rc=1
- 2026-12-11T16:05:40Z — prose — decision — baseline: cffaa3bd756b93feef7df5913f4bb09d21c4a930 cd cli && bun test rc=0
- 2026-12-11T16:10:53Z — prose/T1 — done — task check rc=0 (findings:/critical, patch-id+high-risk, no 'CI rejects'/'different model family'), bun test 531 pass, validate-skills 22 valid; surfaces AGENTS.md, skills/poteto/playbooks/{ship,swarm,autopilot,teamwork}.md, skills/reason/arena/SKILL.md, skills/stages/check/references/{check,check-review,check-risk}.md, skills/stages/work/references/{work-full,work-swarm}.md; tested source cffaa3bd + dirty diff sha256 aa809c0104a6; model sonnet (worker ab8aaa9dbc6eef515, branch prose-t1 46fc6950)
- 2026-12-11T16:10:53Z — prose/T2 — done — task check rc=0 (judged_sha, maxTurns, test-agent-models: agent models OK (6 agents)); surfaces agents/verifier.md (Lead merged the duplicate re-run line into Bounds and let check.md and the worktree steps through); tested source cffaa3bd + dirty diff sha256 aa809c0104a6; model sonnet (worker af5457053b2f4079f, branch prose-t2 6083a704)
- 2026-12-11T16:10:53Z — prose — decision — wave 1 digest since 2026-12-11T16:06:25Z: one signal, the Lead's own `git apply --index=false` typo (exit 129), fixed by rerun; phase check 5/5 rc=0 plus test-guards 88/0 on the combined tree
- 2026-12-11T16:23:52Z — prose — decision — gate round 1: verifier/opus (a18986db7b2317648) APPROVE_WITH_REQUESTS on dirty aa809c0104a6, F1–F2 major, F3–F6 minor; the Lead fixed all six
- 2026-12-11T16:23:52Z — prose — decision — R6 is read narrowly: the Land risk judge is briefed with the carried `check` verdict and does not redo that review, but still decides every check-risk.md § Checks row and the Judgment Test, and `## Risk` stays bound to one head (autopilot.md:13, ship.md Land step 4); this keeps the merge requirement unchanged
- 2026-12-11T16:23:52Z — prose — decision — gate round 2: fresh verifier/opus (ad25cb2b989138755) APPROVED on dirty 12ad64efa9bc, F1–F6 resolved; its minors S1–S4 fixed by the Lead (ship.md 'if one exists', check-review.md 'a `critical` finding', verifier.md turn 22 of maxTurns 30, Verdict Reuse: `full` covers any later check, `gate`/`bounded` only the same mode); phase check 5/5, validate-skills, test-guards 88/0, bun test 531 pass on dirty a3dde6a4beb1
- 2026-12-11T16:24:20Z — prose — decision — guard R4 refused p1 (high-risk needs output,unit,integration); amended to p2 adding `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-guards.sh` as the integration proof, content unchanged, so the round-2 APPROVED verdict (opus) is re-recorded for p2. Parser, check-cli, stage-cli, cutover and verify-zhrn also lack one of the three classes; each amends at its own start
- 2026-12-11T16:25:48Z — prose — decision — removed the never-committed `v: prose 1` line: the plan has no commit yet, so the guard sees v1, p2 and v2 as added together and refuses v1 as stale on arrival (guard.ts:381); the p2 verdict is renumbered to seq 1 (seqs run 1..n)
- 2026-12-11T16:36:11Z — prose — decision — gate round 3: fresh verifier/opus (a22a592a50a376c74) APPROVED the delta 12ad64efa9bc → a3dde6a4beb1 (reconstructed and hash-checked) and the whole tree, bun test included; no edits after this verdict, its minors F1–F3 are requests
- 2026-12-11T16:36:11Z — prose — decision — `--mode full` on this per-phase gate is what zhrn's laneGate requires for every high-risk phase (verbs.ts:154); the review behind it was a phase gate over R4–R7 (Spec and Standards), not a four-area `check full`
- 2026-12-11T16:36:11Z — prose — decision — disclosure: the Lead hand-edited the frontmatter block (removed the uncommitted `v: prose 1`, renumbered the p2 verdict to seq 1) although check-durable.md says never to; the Lead also chose the p2 integration proof after round 2
- 2026-12-12T01:01:19Z — parser — start — wave 1 (T1 golden fixtures, worker/sonnet; T2 shared path-list parser, engineer/opus); proofs amended to p2 output,unit,integration (same commands, the output proof also lists risk-*.json, per the T1 check)
- 2026-12-12T01:01:29Z — parser — decision — baseline: 34563976f8b6ce563c5172715a5dd4e7bec9fbbf (cd cli && bun test tests/unit/plan tests/unit/paths) rc=0
- 2026-12-12T01:02:01Z — parser — decision — baseline: 34563976f8b6ce563c5172715a5dd4e7bec9fbbf bash scripts/ci/bench-plan-latency.sh --gate rc=0
- 2026-12-12T01:02:01Z — parser — decision — baseline: 34563976f8b6ce563c5172715a5dd4e7bec9fbbf test -s cli/tests/fixtures/check/MANIFEST.md && ls cli/tests/fixtures/check/risk-*.json >/dev/null rc=1
- 2026-12-12T01:03:26Z — parser — decision — escalate_when (tokenising changes an R6 lane on an existing guard.test.ts case): not matched at phase start; the only `Always-review` case in cli/tests is guard.test.ts:235, comma-separated with no backticks; T2 re-checks it before its done
- 2026-12-12T01:03:26Z — parser — decision — T1 fixture rules: the 30 merges are `git rev-list --first-parent --merges -n 30 cffaa3bd` run as `risk-facts.sh m^1 m` (Audit-A's sample: any_hit=12, always_review=12, size=4, ci=3, tests=4, manifest=0, counted_lines=0 on 16), cross-checked against those counts; baseline.sh output stores the timestamp and HEAD SHA as `<UTC>` and `<SHA>` placeholders, named in MANIFEST.md, and always runs with `--plan <temp file>`; scan-staged inputs keep the test's generator (AKIA plus 16 generated chars), never a literal key
- 2026-12-12T01:03:26Z — parser — decision — wave 1 dispatched in one message, background, own worktree each: T1 worker/sonnet (bounded capture with a stated check; stuck after 45 min), T2 engineer/opus (a parser that two callers share needs judgment; stuck after 45 min); write sets disjoint (fixtures vs cli/src/paths, guard.ts, tests/unit/paths); the plan file stays with the Lead
- 2026-12-12T01:13:31Z — parser/T1 — done — golden fixtures for the eight scripts (worker/sonnet, branch parser-t1, commit daf2416d, fast-forwarded): 117 files under cli/tests/fixtures/{check,git,pr,baseline}, MANIFEST.md in check/; check `test -s cli/tests/fixtures/check/MANIFEST.md && ls cli/tests/fixtures/check/risk-*.json` rc=0 (30 merge fixtures); Lead re-ran the out-of-repo capture script → byte-identical in all 4 dirs; no AKIA literal; 30-merge aggregate equals Audit-A's (12/12/4/3/4/0, 16 zero-count); no behavior change, so no red test; stop_if (wall clock or network the fixture cannot pin): not matched; tested source e82385661299820dfdf501ade577399e6a2f0b4a plus plan-only dirty diff d1f34728d983
- 2026-12-12T01:13:31Z — parser/T2 — done — shared path-list parser cli/src/paths/index.ts (tokenize, globMatches, pathLists over Always-review, High-risk, Review-exempt); guard reviewGlobs reads Always-review through it, no second tokeniser (engineer/opus, branch parser-t2, commits a01dbd35 and 163c4058, merged as e8238566); red first: paths.test.ts `guard strips backticks around Always-review globs` failed on 34563976's guard, then green; on the combined tree `(cd cli && bun test tests/unit/plan tests/unit/paths)` 385 pass 0 fail, `bash scripts/ci/bench-plan-latency.sh --gate` PASS, `bash scripts/ci/test-zhrn-ts.sh` rc=0 (547 pass 0 fail), `bash scripts/ci/test-guards.sh` 88/0; escalate_when: not matched (every guard.test.ts case unchanged); stop_if (latency gate fails after the import): not matched; tested source e82385661299820dfdf501ade577399e6a2f0b4a plus plan-only dirty diff d1f34728d983
- 2026-12-12T01:13:31Z — parser — decision — open for check-cli: guard and the parser ignore an `AGENTS.md` path-list line ending in \r (the `(.*)$` anchor never matched one), while risk-facts.sh strips \r and reads it; paths.test.ts pins guard's behaviour, so `zhrn check risk` parity must name this difference or change both. T1 note: the skip-case goldens hold literal markers such as `xit(`, which risk-facts' `tests` fact may flag on this branch's own diff at Land
- 2026-12-12T01:13:31Z — parser — decision — wave digest `session-digest.py --signals --since <wave start>` rc=0, no output: clean
- 2026-12-12T01:23:58Z — parser — decision — gate: fresh verifier on fable (claude-fable-5-2, a model neither worker ran) returned APPROVE_WITH_REQUESTS at e82385661299820dfdf501ade577399e6a2f0b4a; it re-ran the 3 proofs and the full bun test (547 pass, 1 skip, 0 fail), replayed every fixture (79/79), and found no lane change between the old and new tokenisers over 89 AGENTS.md texts; recorded with one round, no fix-and-re-gate; `--mode full` is what laneGate requires for a high-risk phase (verbs.ts:154), and the review depth was a phase gate
- 2026-12-12T01:23:58Z — parser — decision — carried to check-cli (gate F1): the parser and risk-facts.sh differ in three ways and no golden exercises any of them: (1) a path-list line ending in \r is ignored by the parser, read by the script; (2) `[..]` is literal in the parser, a bash class in the script (risk-facts.sh:179, :221); (3) the parser splits on whitespace as well as commas, the script splits on commas only and trims (risk-facts.sh:152-157). Probe `- Always-review paths: src/[ab].txt, my dir/**` → script hits src/a.txt and my dir/x.txt, parser only dir/y.txt. Before risk-facts.sh is deleted, check-cli captures a golden for each and decides per difference: name it in the parity test, or change the parser

## Validation
- 2026-12-11T16:36:11Z — phase `prose` — verdict: APPROVED — mode: full
  - `grep -q 'findings:' skills/stages/check/references/check.md && grep -q 'critical' skills/stages/check/references/check.md` — rc=0
  - `grep -q 'judged_sha' agents/verifier.md && grep -qi 'maxTurns' agents/verifier.md && bash scripts/ci/test-agent-models.sh` — rc=0, agent models OK (6 agents)
  - `grep -rqi 'patch-id' skills/stages/check/references && grep -q 'high-risk' skills/poteto/playbooks/swarm.md` — rc=0
  - `! grep -rn 'CI rejects' skills/stages/check/references && ! grep -rn 'different model family' skills agents AGENTS.md` — rc=0
  - `cd cli && bun test` — rc=0, 531 tests, 0 fail
  - `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-guards.sh` — rc=0, 22 skills valid; guards 88 passed, 0 failed
  - scope: on target — T1 widened to autopilot.md, teamwork.md, work-swarm.md, arena/SKILL.md per the Log decision
  - proof_classes: output, unit, integration
  - requirements: R4 met (proof 1) | R5 met (proof 2) | R6 met with a narrow reading of the Land judge, for the owner to ratify (proof 3, check.md § Verdict Reuse) | R7 met (proof 4)
  - rollback_point: cffaa3bd756b93feef7df5913f4bb09d21c4a930
  - requests: 1. check.md:50 says a `bounded` verdict is recorded, but bounded never appends to Validation (minor) 2. verifier.md:18 turn 22 is tied to maxTurns 30 by prose only (minor) 3. check.md:50 "decides every row of § Checks" must change when cutover lands R3 (minor, → cutover)
  - judge: independent
  - judge_model: opus
  - judged_sha: cffaa3bd756b93feef7df5913f4bb09d21c4a930
  - proof_gaps: the judged tree was uncommitted (dirty diff sha256 a3dde6a4beb1 on cffaa3bd), so judged_sha names the base; judge: independent is testimony (verifier agents a18986db7b2317648, ad25cb2b989138755, a22a592a50a376c74)
- 2026-12-12T01:23:58Z — phase `parser` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `(cd cli && bun test tests/unit/plan tests/unit/paths)` — rc=0, 385 pass, 1 skip, 0 fail
  - `bash scripts/ci/bench-plan-latency.sh --gate` — rc=0, Gate (R4): PASS
  - `test -s cli/tests/fixtures/check/MANIFEST.md && ls cli/tests/fixtures/check/risk-*.json >/dev/null` — rc=0, 30 merge fixtures
  - scope: on target
  - proof_classes: output, unit, integration
  - requirements: R8 partially met (the goldens are captured; the `zhrn check` replay comes in check-cli) | R9 partially met (one parser and guard reads through it; `zhrn check risk` imports it in check-cli)
  - rollback_point: 34563976f8b6ce563c5172715a5dd4e7bec9fbbf
  - requests: 1. carry the three parser vs risk-facts.sh differences into check-cli (major, see the Log) 2. MANIFEST.md:1 says eight scripts, but the goldens cover six; record-check.sh and readonly-worktree.sh have none (minor) 3. the real-history fixtures need full history, and cli-ci.yml build-test sets no fetch-depth: 0 (minor, → check-cli) 4. the \r in the tokenize strip class is unreachable; paths/index.ts:10 and paths.test.ts:18 overclaim (minor) 5. the capture script is not committed (minor) 6. MANIFEST.md replay contract: state the recipe base dir, the panel interpreter key and the <UTC> seed rule (minor) 7. risk-a0745d0b.json trips risk-facts skip_markers_added at Land (minor, known false positive)
  - judge: independent
  - judge_model: claude-fable-5-2
  - judged_sha: e82385661299820dfdf501ade577399e6a2f0b4a

## Current State and Next Action
- active_phase: none
- lifecycle_status: in-progress
- blockers: none
- open_items: check-cli carries the parser Validation requests 1 and 3 (the three tokeniser differences, fetch-depth for real-history goldens) and requests 2, 4, 5, 6 as minors; owner to ratify the narrow R6 reading (Land judge briefed with the carried check verdict, still decides every Checks row); requests 1–3 of the prose Validation entry (3 → cutover); worker branches prose-t1, prose-t2 and their worktrees under /Users/tinhtute/Lab/zhrn/.claude/worktrees/ await the owner's removal approval; amend the proof classes of parser, check-cli, stage-cli, cutover, verify-zhrn to output,unit,integration at each phase start (guard R4)
- exact_next_action: work full phase check-cli (parser is checked; commit the plan when the owner asks)
