# zhrn contract — TypeScript/Bun CLI

## What the binary is

`zhrn` is an installer/updater binary whose lifecycle surface is `zhrn plan`, plus
the `check`, `git` and `pr` subcommands the stages call, `runtime detect`, whose
host profile the swarm and teamwork playbooks read, and `teamwork conformance`,
which checks a teamwork runtime adapter.
v0.15 deleted the earlier lifecycle command surface and the derived-database
layer from source; `zhrn plan` keeps its state in the plan's frontmatter block only. v0.24 rewrote
the implementation from Go to Rust; ADR 0023 then moved the implementation
to TypeScript/Bun without changing that surface. The installer registers exactly
three verbs — `install`, `update`, and `uninstall` — as listed below and in
`cli/src/routes.ts`; `plan`, `check`, `git`, `pr`, `runtime` and `teamwork`
are dispatched from `cli/src/cli.ts` before the installer loads, each loading
only its own module.

The installer commands in this contract mirror exactly what
`cli/src/routes.ts` registers, and vice versa; the other six are dispatched separately.

## How it is built

The TypeScript/Bun implementation lives in `cli/` (`package.json`, `src/`,
`tests/`). The managed doc set is embedded at compile time from
`cli/docs/embedded/` through Bun text imports. `cli/tests/` keeps the
WORKFLOW router byte-identical to its projection at `.monows/WORKFLOW.md` and covers
install/update/uninstall lifecycle fixtures. Procedures belong to the six
independently installed workflow skills; the binary does not install skills.

The version string is compile-time: the release workflow passes the bare
version from the `cli/v...` tag to `cli/scripts/release.ts`, which defines
`process.env.ZHRN_VERSION` in the compiled binary. Native release binaries
are built with `bun build --compile`, without bytecode, and with consumer
`.env` and `bunfig.toml` autoloading disabled.

## Command surface

| Verb | Behavior |
|---|---|
| `install` | Projects the managed doc set (WORKFLOW, AGENTS block, PROJECT identity scaffold, ignore entries), records upstream hashes under `.zhrn/base/`, and prints a deterministic read-only brownfield report. Idempotent; exits 0. |
| `update` | Overwrites `WORKFLOW.md`; conservatively retires allowlisted legacy procedures using recorded hashes, ownership and saved originals (ADR 0015); writes `.monows/PROJECT.md` only when absent; replaces the marked `AGENTS.md` block unless its sha256 differs from the one recorded in `.zhrn/base/manifest.json`, in which case it prints the diff, writes nothing, and exits non-zero (`--force` replaces it). `--check [--all]` reports drift read-only and exits 1 on drift. `install`, `update` and `uninstall` migrate a pre-rename (v0.40.x) layout in the same transaction: the old state directory moves to `.zhrn/`, the old AGENTS.md markers, `.gitignore` lines and manifest key are rewritten, and the old registry folds into `$XDG_CONFIG_HOME/zhrn/repos` on the first registry write; when both state directories exist they refuse and write nothing. Other consumer files are untouched; retained retired files stop being active targets (ADRs 0011/0015). |
| `plan` | `zhrn plan new\|next\|gate\|amend\|close\|abandon\|block\|unblock\|status\|migrate\|base\|log\|baseline`, `guard` and `merge`: the plan state machine over the frontmatter block (`log` inserts one stamped `## Log` line and leaves the block untouched; `baseline` runs the gate commands and appends `baseline:` decision lines; `abandon --reason '<text>'` ends a plan the owner dropped, whatever its phases say, where `close` needs every phase done), dispatched from `cli/src/cli.ts` before the installer loads. `--plan <slug>` is required only when more than one plan is active. Exit 0 ok, 1 refusal (stderr `refused: <field>: <rule>; next: <command>`), 2 usage, 3 internal or git error. Commit ids in the block (`base`, the `v` judged SHA, `close`, `abandon`) are full SHA-1 (40 hex) or SHA-256 (64 hex) ids, and each must match the base's object format. |
| `check` | `zhrn check risk <base> <head>\|panel\|proof\|worktree`: risk facts as JSON, the check-panel merge, proof re-execution (`sh -c`, 300 s each) and a read-only verify worktree. Exit 0 ok, 1 a check failed or was refused, 2 usage or git error. |
| `git` | `zhrn git scan\|group`: scans the staged files for secrets and risky filenames (prints `file:line`, never the value), or groups them into commit kinds. Exit: scan 0 clean, 1 hit; 2 usage or not a repository; 3 the scan could not run. |
| `pr` | `zhrn pr state <pr>...`: one tab-separated row per PR (state, head SHA, pass/fail/pending counts by each check's latest run). Exit 0, 1 any ERROR row, 2 usage. |
| `runtime` | `zhrn runtime detect [--json]`: detects the agent host (T3 Code, Claude Code, Codex, pi) and terminal (rex, herdr) from environment markers and prints the matched profiles' operations from `cli/src/runtime/runtimes.json`. Inner hosts win; `ZHRN_HOST` or `ZHRN_TERMINAL`, set per command, forces one. Exit 0 (no match is not an error), 2 usage, 3 internal error. |
| `teamwork` | `zhrn teamwork conformance --runtime mock\|pi\|herdr\|rex`: runs the runtime-conformance exercise against a code adapter and prints JSON evidence (herdr on a private server under `/tmp`, rex one session per agent). Exit 0 ok, 1 conformance failure, 2 usage, 3 internal error. |
| `uninstall` | Removes managed files only. A file locally modified beyond both its base and upstream is left in place with a warning; consumer-owned bytes are never deleted (R12). |

Shared flags: `--root <dir>` overrides the target repository (default: git toplevel of the working directory). The root command also registers `-v, --version`, which prints `zhrn version <v>` and exits 0.

## Where the guarantees live now

Fail-closed guarantees live in the repository's **pre-commit hook**, which
reads staged bytes and trusts no marker an agent writes:

1. **Proof re-execution** — a new block line `v: <phase> <seq> APPROVED|APPROVE_WITH_REQUESTS …`
   re-runs every `p:` proof of that phase (`sh -c`, 300 s timeout each, exit 0);
   any failure rejects the commit naming the command and its output tail. A
   `REQUEST_CHANGES` line re-runs nothing.
2. **Independent judge (high-risk)** — on a plan whose block says
   `lane: high-risk`, a new `v` line must name `independent`, a judge model
   listed in `judges` of `models.json`, and a judged SHA inside the range (a full
   SHA-1 or SHA-256 id in the plan base's object format).
3. **Independent judge (full)** — a new `v` line with mode `full` and a
   `same-session` judge is rejected, on every lane.
4. **Several active plans are allowed** — zero is a valid idle state, and a
   `zhrn plan` verb needs `--plan <slug>` only when more than one plan is active.

Handoff absorb is playbook protocol, not a hook: close cannot `git mv`
without an `absorb:` line. Missing absorb is not a commit rejection.

The plan guards are implemented once in `zhrn plan guard`; the hooks are thin
wrappers around it and the CI job calls it with `--range <base>..<head>`, so
neither can drift from the other. One difference is deliberate: pre-push adds
`--no-proofs` for a branch proven not to be the default one, so it runs every
structural rule but leaves proof re-execution to pre-commit and CI.
`.github/workflows/cli-ci.yml` re-runs the full guard against pushed commits,
covering anyone who bypasses local hooks.

Tool allow/deny is the **host** agent runtime (Claude/Pi/Codex), not this
binary. Default shape the host should own: READ files allowed; RUN TESTS
inside a sandbox; WRITE inside the workspace; NETWORK scoped by task;
DEPLOY and DELETE DATA require approval. zhrn authorizes only
managed-doc `install`/`update`/`uninstall` and, via the hook, commits of
clean Validation entries.

Repository scripts:

- `scripts/install-git-hooks.sh` — installs the hooks (also embeds the guard core)

Stages call `zhrn plan`, `zhrn check`, `zhrn git` and `zhrn pr`; `check` and Land need the `zhrn` binary and fail closed without it. `zhrn check proof` runs proof commands and keeps each exit code; the check stage stops without it.

## What carries the state

Git-committed markdown alone: plans under `.monows/plans/{active,completed}/*.md`
with Goal, Phases and Verification, append-only Log and Validation, and
Current State and Next Action sections; ADRs under
`docs/decisions/`; session memory as plain files under `docs/memory/`
(convention). The twelve canonical procedures live under
`skills/stages/<stage>/references/` and are independently installed into
the host. Consumer data stays in the consumer repository. Retained legacy
files are not a fallback for missing skills.

The previous derived database was an index whose only consumer — the CLI
lifecycle surface deleted above — is gone. What it was, why it was removed,
and where consumers should pin: see the v0.15 section of
`git show cli/v0.41.0:CHANGELOG.md`, the archive of record for this removal.

## Skill-owned procedure migration

ADR 0015 removes playbook distribution from the binary. Install the six workflow
skills independently before upgrade. Matching installer-created legacy copies
are removed; proven saved originals are restored. Edited, unknown or conflicting
files retain their recovery records. Failure returns nonzero with retry evidence;
missing base means keep, and corrupt base refuses before writes. The active base
manifest, ownership ledger and original payloads have distinct roles.

## Historical breaking changes

v0.24 is a breaking release for the CLI's implementation and release
mechanics: help, usage and error text differs from cobra's, releases publish
under the `cli/v...` tag instead of the bare version, and darwin/amd64 is no
longer built (Apple discontinued x86_64 macOS and GitHub is retiring its
Intel runners; Intel Macs run the arm64 binary under Rosetta 2). The three
verbs, their flags, their exit codes, the bytes they write and the
`base/manifest.json` schema are unchanged — a manifest written by
Go v0.23.1 was read, updated and uninstalled by the Rust binary without a
forced reinstall; the current TypeScript/Bun implementation keeps that
Rust-era state compatibility. See the v0.24 section of `git show cli/v0.41.0:CHANGELOG.md`.

v0.15 is a breaking release. Consumers should pin the last 0.14.x release to
keep the previous lifecycle binary working; see the v0.15 section of
`git show cli/v0.41.0:CHANGELOG.md`.
