# PROJECT — identity (answer inline; this is the single forced write step at
# brainstorm lock; keep the whole file at or under 50 lines)

## What is this project?
- zstack (formerly zhrn and mono-harness): the source repository for `zstack-cli`, a
  TypeScript/Bun install/update/uninstall CLI with the `zstack-cli plan` state machine and the `zstack-cli check`, `zstack-cli git` and `zstack-cli pr` helpers (the check stage and Land need the binary and fail closed without it), `zstack-cli runtime detect` host profiles, plus the independently installed SDLC skills,
  harness agents and workflow guards.
- `zstack-cli` scaffolds and maintains a markdown-first workflow harness in a
  consumer git repository. It does not run the lifecycle.

## Who is it for?
- The owner and contributor agents working in this repository, plus consumers
  who install the managed doc set and skills into their own repositories.

## Non-goals
- No edits to consumer repositories beyond the managed set; no fabricated
  backfill of consumer history.

## What are the gate commands?
- run from: the repository root
- tests/types/package: `bash scripts/ci/test-zstack-cli-ts.sh`
- release smoke: `bash scripts/ci/test-zstack-cli-ts.sh --release`
- hooks/guards: `bash scripts/ci/test-guards.sh`
- agents: `bash scripts/ci/test-agent-models.sh`
- lint: `bash scripts/ci/test-lint-tools.sh`; the TypeScript typecheck runs in
  `test-zstack-cli-ts.sh`; no format command

## Architecture in one breath
- runtime shape: one Bun-compiled TypeScript binary whose entrypoint is
  `cli/src/cli.ts`, exposing install / update / uninstall, `plan` (the plan state machine), and
  the `check`, `git`, `pr` and `runtime` subcommands the stages call.
- implementation layout: command metadata in `cli/src/commands.ts`, installer
  behavior in `cli/src/installer/`, managed document projection in
  `cli/src/projection/`, and filesystem mutation through
  `cli/src/transaction/plan.ts`.
- state: `.monows/plans/` for lifecycle history and `.zhrn/base/` in
  consumer repositories for installer bookkeeping.
- workflow procedures live in `skills/stages/<stage>/references/`; the embedded
  router source is `cli/docs/embedded/WORKFLOW.md`, mirrored byte-identically to
  `.monows/WORKFLOW.md` by the CLI tests.
- fail-closed pre-commit guards are installed by `scripts/install-git-hooks.sh`;
  CI fixture gates live in `scripts/ci/`.

## What are we working on right now?
- no plan is active. The zstack-cli rewrite proposed in PR #448 shipped in 0.50.0
  (2026-12-28).
