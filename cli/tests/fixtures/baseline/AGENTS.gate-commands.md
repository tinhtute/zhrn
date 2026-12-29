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

# [CI] Guard fixture tests for the pre-commit hook's ZGUARD-CORE block — .github/workflows/cli-ci.yml, job `hook-guard`
bash scripts/ci/test-guards.sh

# [CI] Skill frontmatter (every tracked SKILL.md; warnings never fail) — .github/workflows/skills-ci.yml, job `validate-skills`, on every PR and on master pushes that touch a SKILL.md or skill script.
bash scripts/ci/validate-skills.sh

# [CI] Skill script and check-panel tests — .github/workflows/skills-ci.yml, jobs `skill-scripts`, `risk-facts`, `panel-merge`
bash scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-risk-facts.sh && python3 -I scripts/ci/test-panel-merge.py

# zstack-cli plan state machine: the unit tests run in [CI] through `build-test` (test-zstack-cli-ts.sh runs `bun test`); the scripts below are [local] (no workflow runs them yet; promote to [CI] when cli-ci.yml invokes them)
(cd cli && bun test tests/unit/plan)
bash scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --trailer && bash scripts/ci/test-plan-guard.sh --range
bash scripts/ci/test-plan-consumer.sh && bash scripts/ci/test-plan-merge.sh && bash scripts/ci/test-plan-invariants.sh

# [local] Before/after measurement: bench-plan.sh --check covers the replay fixtures, `--check effort` and `--check tokens` build zstack-cli from cli/
bash scripts/ci/bench-plan.sh --check && bash scripts/ci/bench-plan.sh --check effort && bash scripts/ci/bench-plan.sh --check tokens

# [CI] Runner-relative latency gate (R4) — .github/workflows/cli-ci.yml, job `plan-latency-gate` (report-only on ubuntu-latest: a miss does not fail the job; macOS is gated locally); the plan guard over the PR range (R13) — job `plan-guard-range`
bash scripts/ci/bench-plan-latency.sh --gate
```

The pre-commit hook also runs `scripts/ci/validate-skill.sh` on changed skills
once installed with `bash scripts/install-git-hooks.sh --force`.

Run one Bun test file: `cd cli && bun test tests/unit/installer/install.test.ts`.

