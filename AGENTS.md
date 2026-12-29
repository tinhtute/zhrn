# AGENTS.md

This file provides guidance to coding agents (Claude Code, Codex, etc.) working in this repository.

## Repository Overview

This is the personal zstack repository for `therealtinhtute`: a `skills.sh`-compatible agent skill set for the SDLC, plus `zstack-cli`, the TypeScript/Bun CLI/protocol that keeps that lifecycle legible and portable across coding agents. See `.monows/PROJECT.md` for scope and non-goals.

## Layout and Pipeline

Skills live in `skills/poteto/` and `skills/{stages,reason,tools}/<name>/`; the TypeScript/Bun `zstack-cli` CLI in `cli/`; the harness agents (`scout`, `worker`, `engineer`, `verifier`, `challenger`) in `agents/`, their model policy in `models.json`, installed by `bash scripts/install-agents.sh`; pull and reinstall everything on this machine (skills, agents, hooks, `zstack-cli`) with `bash scripts/reinstall-all.sh`, which ends in a ✓/✗ table (`--verify` prints only the table); machine setup (global CLAUDE.md, rules, settings, mods, installer, statusline) lives in the separate repo https://github.com/tinhtute/monoclaudian; plans in `.monows/plans/`; workflow procedures in each owning skill's `references/`. The workflow chain and its stage contracts: `skills/stages/README.md`.

Plans are committed markdown (`.monows/plans/active/{slug}.md`); pre-commit guards (`scripts/install-git-hooks.sh`) re-execute proofs and require a declared `judge: independent` label, with a `judge_model` from the `models.json` `judges` allowlist, on high-risk and `full` checks (the label is declared, not proven); a plan needs its `zhrn-plan` block, and one that has a run contract is held to its confirmed Goal and acceptance commands (a guard newer than 0.49.0; 0.49.0 refuses such a plan as malformed); several plans may be active, and `zstack-cli plan` needs `--plan <slug>` only when more than one is. A stage reads its reference once per session and calls `zstack-cli plan next` before each plan transition. Edit procedures in `skills/stages/<stage>/references/`. For the managed router, change `cli/docs/embedded/WORKFLOW.md` and copy the same bytes to `.monows/WORKFLOW.md`; `cd cli && bun test` checks this mirror. Editing a file under `skills/stages/*/references/` → run `cd cli && bun test`: the TypeScript test suite covers embedded document projection and companion files, which `validate-skill.sh` does not check. Repo-wide find/replace or rename sweeps exclude `.monows/plans/completed/`: they stay as history, and the guard refuses any change to one without a block.

## Gate Commands

`check` runs these at a phase gate or before a PR; a plain commit needs only the
pre-commit hook. The `[CI]` and `[local]` labels are two levels of enforcement
reach in `skills/stages/retro/references/encoding-invariants.md` § 5, separate from
a check's rung — declare the reach, do not assert enforcement the repository does not have.

```bash
# [CI] TypeScript/Bun CLI: typecheck, tests, deterministic packaging — .github/workflows/cli-ci.yml, job `build-test`
bash scripts/ci/test-zstack-cli-ts.sh

# [CI] TypeScript/Bun release dry-run — .github/workflows/cli-ci.yml, job `typescript-bun-release`
bash scripts/ci/test-zstack-cli-ts.sh --release

# [CI] Agent model policy (agents/*.md vs models.json) — .github/workflows/cli-ci.yml, job `agent-models`
bash scripts/ci/test-agent-models.sh

# [CI] zstack-cli installer and reinstall-all script fixtures — .github/workflows/cli-ci.yml, job `install-script`
bash scripts/ci/test-install-zstack-cli.sh && bash scripts/ci/test-reinstall-all.sh

# [CI] Lint: knip, shellcheck and actionlint, each pinned; nothing found here and one planted problem found by each. Then the self-test of the test measurement — .github/workflows/cli-ci.yml, job `lint-tools`
bash scripts/ci/test-lint-tools.sh && bash scripts/ci/measure-tests.sh --self-test

# [CI] Guard fixture tests for the pre-commit hook's ZGUARD-CORE block — .github/workflows/cli-ci.yml, job `hook-guard`
bash scripts/ci/test-guards.sh

# [CI] A scratch run from the goal to a fake deploy: one stop, the approved commit only, the four merge checks, rollback, and each rule broken once — .github/workflows/cli-ci.yml, job `hook-guard`
bash scripts/ci/test-autonomous-run.sh && bash scripts/ci/test-autonomous-run.sh --selftest

# [CI] Skill frontmatter (every tracked SKILL.md; warnings never fail) — .github/workflows/skills-ci.yml, job `validate-skills`, on every PR and on master pushes that touch a SKILL.md or skill script.
bash scripts/ci/validate-skills.sh

# [CI] Brief card, written-evidence and NOTICE pin guards (each also proves its negative fixtures fail) — .github/workflows/skills-ci.yml, job `validate-skills`
bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh && bash scripts/ci/test-notice-pin.sh

# [CI] Skill script tests — .github/workflows/skills-ci.yml, job `skill-scripts` (`zstack-cli check|git|pr` are covered by `bun test` in cli-ci.yml's `build-test`)
bash scripts/ci/test-skill-scripts.sh

# [CI] Behaviour list of the rewrite: module table, frozen answers, size of cli/src, the recorded answer of every command, the replay of 415 past commits and 386 plan files against the pinned baseline (needs full history), and their self-tests; on a stacked branch add `--base "$(git merge-base HEAD <base branch of the PR>)"` to the first command — .github/workflows/cli-ci.yml, job `plan-guard-range`
bash scripts/ci/test-behaviour-list.sh && bash scripts/ci/test-behaviour-list.sh --table-selftest && bash scripts/ci/test-behaviour-list.sh --frozen-selftest && bash scripts/ci/test-behaviour-list.sh --size-selftest && (cd cli && bun tests/replay/commands.ts --self-test && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test && bun tests/replay/plan-history.ts --forward)

# [local] Risk-history replay: `zstack-cli check risk` against the 30 real-history goldens, and the path globs against the matcher before extended globs were refused; both need full history, so no CI job runs them (CI checks out shallow)
(cd cli && bun tests/replay/risk-history.ts && bun tests/replay/paths-glob.ts)

# zstack-cli plan state machine: the unit tests run in [CI] through `build-test` (test-zstack-cli-ts.sh runs `bun test`); the scripts below are [local] (no workflow runs them yet; promote to [CI] when cli-ci.yml invokes them)
(cd cli && bun test tests/unit/plan)
bash scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --trailer && bash scripts/ci/test-plan-guard.sh --range
bash scripts/ci/test-plan-consumer.sh && bash scripts/ci/test-plan-merge.sh && bash scripts/ci/test-plan-invariants.sh

# [local] Before/after measurement: bench-plan.sh --check covers the replay fixtures, `--check effort` and `--check tokens` build zstack-cli from cli/
bash scripts/ci/bench-plan.sh --check && bash scripts/ci/bench-plan.sh --check effort && bash scripts/ci/bench-plan.sh --check tokens

# [CI] Formal domains `installer`, `risk` and `run-flow` of .monows/proof-policy.json: their checks pass, fail on a broken copy, and their records agree — .github/workflows/cli-ci.yml, job `formal-domain`
for d in installer risk run-flow; do for m in --record --clean --broken; do bash scripts/ci/test-formal-domain.sh $m $d || break 2; done; done

# [local] Before you delete a test: list it in cli/tests/replay/test-cleanup.tsv with the tests that catch the same breaks. The record holds for the commit that deleted the tests; a later edit of a listed line of cli/src makes it stale, which is no fault
bash scripts/ci/measure-tests.sh --covered

# [local] Formal pilot: each fast-check and TLA-ts check under cli/tests/formal and its broken variant, within 240 s; `--check-report` checks .monows/research/tla-ts/README.md (CI runs only the modules of the formal domains)
bash scripts/ci/test-formal-pilot.sh && bash scripts/ci/test-formal-pilot.sh --check-report

# [CI] Runner-relative latency gate (R4) — .github/workflows/cli-ci.yml, job `plan-latency-gate` (report-only on ubuntu-latest: a miss does not fail the job; macOS is gated locally); the plan guard over the PR range (R13) — job `plan-guard-range`
bash scripts/ci/bench-plan-latency.sh --gate
```

The pre-commit hook also runs `scripts/ci/validate-skill.sh` on changed skills
once installed with `bash scripts/install-git-hooks.sh --force`.

Run one Bun test file: `cd cli && bun test tests/unit/installer/install.test.ts`.

## Exercise

The recipe `skills/stages/check/references/check-exercise.md` starts from. Run `zstack-cli` against a throwaway repository, never this one:

```bash
cd cli && bun install --frozen-lockfile && bun build src/cli.ts --outfile dist/zstack-cli-dev --target bun >/dev/null && BIN=$PWD/dist/zstack-cli-dev
export XDG_CONFIG_HOME=$(mktemp -d)   # keep the real repo registry untouched
T=$(mktemp -d) && cd "$T" && git init -q
"$BIN" install     # expect rc=0; .monows/WORKFLOW.md, .monows/PROJECT.md, AGENTS.md, .gitignore created
"$BIN" uninstall   # expect rc=0; `git status --porcelain` is empty afterwards
```

## Architecture Notes

- **Skill format:** All skills follow the `skills.sh` standard — YAML frontmatter with `name` and `description`, imperative instructions, optional `references/` and `scripts/` directories.
- **Rules live in monoclaudian:** `~/.claude/rules/` is installed from the monoclaudian repo; edit rules there, not here.

<!-- ZHRN:BEGIN -->
## Harness

Start from the requested outcome; the repository is the system of record. Read `.monows/WORKFLOW.md` and only the material the task needs.

- Answers, reviews, diagnoses, plans, and status reports are read-only.
- A bounded change needs no plan: implement and validate.
- Use one `.monows/plans/active/` file when work spans sessions, has dependencies, or needs recovery; move it to `.monows/plans/completed/` only after validation, or after `zstack-cli plan abandon` when the owner drops it.
- Before adding an externally observable policy, find its repository authority; IF materially different choices remain open → stop before edits (a configurable default is not authority).
- Claim completion only with executable or observable evidence.

`zstack-cli` installs, updates, and uninstalls the harness; `zstack-cli plan new` and `lock` write a plan's draft, run contract and phases; after that `zstack-cli plan` moves it one appended block line per transition, except `zstack-cli plan base`, which writes a missing `base:` line and appends one Log decision line. There is no task database. There is no parallel control-plane state.
<!-- ZHRN:END -->

## Unattended Shipping

Read by the land step of `skills/poteto/playbooks/shipping.md` and the rubric in `skills/stages/check/references/check-risk.md`.

- Auto-merge: low-risk
- Auto-merge is advisory: the landing session judges the risk in-session per `skills/stages/check/references/check-risk.md`; no CI check enforces the verdict
- Always-review paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, skills/stages/check/**, models.json, agents/**, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto/**, skills/poteto-mode/**
- High-risk paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto/**, skills/poteto-mode/**
- Review-exempt paths: cli/package.json, cli/bun.lock, .github/dependabot.yml
- Why exempt: the owner rates version bumps and Dependabot config as low risk (decided in #221); every other CI path still needs review. `zstack-cli check risk` exempts `cli/package.json` only for a proven version-only bump, so a script or dependency change there needs review
- Merge method: merge (the repo disables GitHub auto-merge, so wait for green with `gh pr checks --watch`, never `gh pr merge --auto`)
