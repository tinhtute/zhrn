# zstack-cli contract — TypeScript/Bun CLI

## What the binary is

`zstack-cli` is an installer/updater binary whose lifecycle surface is `zstack-cli plan`, plus
the `check`, `git` and `pr` subcommands the stages call, and `runtime detect`, whose
host profile the `swarm` playbook and the `work` skill read.
v0.15 deleted the earlier lifecycle command surface and the derived-database
layer from source; `zstack-cli plan` keeps its state in the plan's frontmatter block only. v0.24 rewrote
the implementation from Go to Rust; a later release moved the implementation
to TypeScript/Bun without changing that surface. The installer registers exactly
three verbs — `install`, `update`, and `uninstall` — as listed below and in
`cli/src/commands.ts`, which also declares `check`, `git`, `pr` and `runtime`; each
command loads only its own module. `plan` and `check formal` are dispatched from
`cli/src/cli.ts` before that file loads, and parse their own arguments.

The installer commands in this contract mirror exactly what
`cli/src/commands.ts` declares, and vice versa.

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
| `install` | Projects the managed doc set (WORKFLOW, AGENTS block, PROJECT identity scaffold, ignore entries), wires a git repository for `zstack-cli plan` (five hooks: `pre-commit`, `prepare-commit-msg`, `commit-msg`, `pre-merge-commit` and `pre-push`; a `.gitattributes` line and the `merge.zhrn-plan` driver in the local git config), writes `.github/workflows/zhrn-plan-guard.yml` where no file exists, records upstream hashes under `.zhrn/base/`, and prints a deterministic read-only brownfield report. Idempotent; exits 0, or 1 with nothing written when a hook slot holds a hook zstack-cli did not write or one edited since, or when `core.hooksPath` points outside the repository. |
| `update` | Overwrites `WORKFLOW.md`; when the manifest has no row for it, saves the original first as `install` does, or refuses when another original is already saved; conservatively retires allowlisted legacy procedures using recorded hashes, ownership and saved originals; writes `.monows/PROJECT.md` only when absent; replaces the marked `AGENTS.md` block unless its sha256 differs from the one recorded in `.zhrn/base/manifest.json`, in which case it prints the diff, writes nothing, and exits non-zero (`--force` replaces it). `--check [--all]` reports drift read-only and exits 1 on drift. `install`, `update` and `uninstall` migrate a pre-rename (v0.40.x) layout in the same transaction: the old state directory moves to `.zhrn/`, the old AGENTS.md markers, `.gitignore` lines and manifest key are rewritten, and the old registry folds into `$XDG_CONFIG_HOME/zhrn/repos` on the first registry write; when both state directories exist they refuse and write nothing. It refreshes the hooks an earlier `install` wrote and adds none to a repository without them; in a repository with them, an edited or foreign hook in one of the five slots is refused, also with `--force`. Other consumer files are untouched; retained retired files stop being active targets. |
| `plan` | `zstack-cli plan new\|lock\|answer\|may-deploy\|next\|gate\|amend\|close\|abandon\|block\|unblock\|status\|migrate\|base\|log\|baseline`, `guard` and `merge`: the plan state machine over the frontmatter block (`log` inserts one stamped `## Log` line and leaves the block untouched; `baseline` runs the gate commands and appends `baseline:` decision lines; `abandon --reason '<text>'` ends a plan the owner dropped, whatever its phases say, where `close` needs every phase done; the run contract verbs are below), dispatched from `cli/src/cli.ts` before the installer loads. `--plan <slug>` is required only when more than one plan is active. Exit 0 ok, 1 refusal (stderr `refused: <field>: <rule>; next: <command>`), 2 usage, 3 internal or git error; `may-deploy` adds 4, the commit is already running. Commit ids in the block (`base`, the `v` judged SHA, the `a` answers, `close`, `abandon`) are full SHA-1 (40 hex) or SHA-256 (64 hex) ids, and each must match the base's object format. Needs git 2.36 or newer. |
| `check` | `zstack-cli check risk <base> <head>\|panel\|proof\|formal\|worktree`: risk facts as JSON, the reviewer-panel merge, proof re-execution (`sh -c`, 300 s each), one model or property checker with its outcome classified, and a read-only verify worktree. Exit 0 ok, 1 a check failed or was refused, 2 usage or git error; `formal` adds 10 violation, 20 inconclusive, 30 tool missing, 40 spec error. |
| `git` | `zstack-cli git scan\|group`: scans the staged files for secrets and risky filenames (prints `file:line`, never the value), or groups them into commit kinds. Exit: scan 0 clean, 1 hit; 2 usage or not a repository; 3 the scan could not run. |
| `pr` | `zstack-cli pr state <pr>...`: one tab-separated row per PR (state, head SHA, pass/fail/pending counts by each check's latest run). Exit 0, 1 any ERROR row, 2 usage. `zstack-cli pr may-merge <pr> --plan <slug> [--fix]`: prints the head an agent may merge without the owner's label. Exit 0 may merge, 1 refused with one line per missing check, 2 usage. |
| `runtime` | `zstack-cli runtime detect [--json]`: detects the agent host (T3 Code, Claude Code, Codex, pi) and terminal (rex, herdr) from environment markers and prints the matched profiles' operations from `cli/src/runtime/runtimes.json`. Inner hosts win; `ZHRN_HOST` or `ZHRN_TERMINAL`, set per command, forces one. Exit 0 (no match is not an error), 2 usage, 3 internal error. |
| `uninstall` | Removes managed files only. A file locally modified beyond both its base and upstream is left in place with a warning; consumer-owned bytes are never deleted (R12). |

Shared flags: `--root <dir>` overrides the target repository (default: git toplevel of the working directory). The root command also registers `-v, --version`, which prints `zstack-cli version <v>` and exits 0.

### Run contract

A plan's block may hold a run contract. It adds lines to format version 1; every older block keeps its bytes.

```text
until: verified|pr|merged|live
roles: <decides> <accepts>
a: goal|deploy|accept|deploying|live <seq> yes|no <role> <commit id> <hash>
```

`<hash>` is the first 12 hex characters of the SHA-256 of the `until` and `roles` lines and the `## Goal` text, so an answer counts only for the Goal it was given for.

- `new <slug> --lane <lane>` without a phase writes a draft. `new <slug> --phase ...` adds every phase to a draft or a locked plan, once.
- `lock` writes `until`, `roles` and the first goal yes to a draft that has no phases. Without `--confirm <hash>` it prints the Goal, a `proof R<n>: <command>` line per acceptance command and the hash, writes nothing and exits 1. It refuses a Goal without a requirement line, a requirement without a backticked acceptance command, a leftover `<...>`, and `--by agent` without an `assumptions:` line. `answer goal` confirms a changed Goal the same way.
- With phases, every acceptance command must be, byte for byte, a proof in a current proof set: `new`, `amend` and `close` refuse without it.
- `until: live` alone adds stops. `close` then needs a deploy yes from the first role, an accept yes from the second, and a last live answer that is a yes and came after the last deploy yes, all for the current Goal, and nothing but the plan's own file may differ between the approved commits and the live one, nor between the live one and the commit some phase was last judged on. `agent` cannot answer deploy or accept.
- `may-deploy` holds a commit to the same rule before a deploy, and refuses while a phase is not judged or when no phase was judged on that code; `--onto <ref>` also refuses a commit that lacks `<ref>`. One deploy yes covers one deploy: `may-deploy --start`, asked right before the deploy, writes `a: deploying`, and from then on, or from a live answer on, every `may-deploy` refuses until a new deploy yes, unless `--version-cmd` prints that very commit (exit 4). Without `--start` it reads only. The line counts where the plan file has it: commit and push it, or another checkout does not know that the yes was used.
- `answer live` runs the check itself and writes its result: nobody types that answer through the CLI. The version command has to print the commit before and after the check. A no stands until a new deploy yes: a retry is refused. A check that is not installed, or a version that cannot be read after the check, is a no too. zstack-cli runs no deploy and no rollback, and cannot stop a deploy that does not ask.
- zstack-cli prints no answer of its own for a person: a `next:` that needs one shows `<yes|no>`. Only the `--confirm` step of `lock` and `answer goal` repeats the answer that was just typed.
- `until: pr` and `until: merged` add no stop to `close`. `zstack-cli pr may-merge` reads the value: it refuses a plan that does not go `until: merged` or `live`.

**Answers are declared, not proven.** `--by` names a role; nothing proves who ran the command, and an `a:` line can be typed into the file by hand. An agent can write the owner's deploy yes. The line is visible in the diff; nothing else catches it.

A plan without a contract behaves as before.

## Where the guarantees live now

Fail-closed guarantees live in the repository's **pre-commit hook**, which
reads staged bytes and trusts no marker an agent writes:

1. **Proof re-execution** — a new block line `v: <phase> <seq> APPROVED|APPROVE_WITH_REQUESTS …`
   re-runs every `p:` proof of that phase (`sh -c`, 300 s timeout each, exit 0);
   any failure rejects the commit naming the command and its output tail. A
   `REQUEST_CHANGES` line re-runs nothing.
2. **Independent judge (high-risk)** — on a plan whose block says
   `lane: high-risk`, or whose range touches a path that `AGENTS.md` or a
   built-in glob raises to it (a `Review-exempt` path does not), a new `v` line
   must name `independent`, a judge model listed in `judges` of `models.json`,
   and a judged SHA inside the range (a full SHA-1 or SHA-256 id in the plan
   base's object format).
3. **Independent judge (full)** — a new `v` line with mode `full` and a
   `same-session` judge is rejected, on every lane.
4. **A plan needs a block** — a commit that adds or changes a plan without a
   `zhrn-plan` block is refused, under `active/` and `completed/`, until
   `zstack-cli plan migrate` converts it. A `README.md` in either folder is not a plan.
   The block may not name a lower lane than the old header; a header lane zstack-cli
   does not know counts as `high-risk`.
   Record lines (`p:`, `v:`, `a:`, `close:`, `abandon:`) are append-only; the
   Log and Validation text is checked only while a plan is migrated.
5. **Run contract** — the last goal answer is a yes to the Goal, `until` and
   `roles` in the committed text, every acceptance command is a current proof,
   each new `a:` line names a role that may give it, and a `close:` line meets
   the rules above. An `a:` line is still declared, not proven.
6. **Several active plans are allowed** — zero is a valid idle state, and a
   `zstack-cli plan` verb needs `--plan <slug>` only when more than one plan is active.

Handoff absorb is playbook protocol, not a hook: close cannot `git mv`
without an `absorb:` line. Missing absorb is not a commit rejection.

The plan guards are implemented once in `zstack-cli plan guard`; the hooks are thin
wrappers around it and the CI job calls it with `--range <base>..<head>`, so
neither can drift from the other. One difference is deliberate: pre-push adds
`--no-proofs` for a branch proven not to be the default one, so it runs every
structural rule but leaves proof re-execution to pre-commit and CI.
`--range` also runs the checks of every `.monows/proof-policy.json` domain the
range touches, with or without a plan (`COVERED:`); a commit only names them.
`.github/workflows/cli-ci.yml` re-runs the full guard against pushed commits,
covering anyone who bypasses local hooks.

Tool allow/deny is the **host** agent runtime (Claude/Pi/Codex), not this
binary. Default shape the host should own: READ files allowed; RUN TESTS
inside a sandbox; WRITE inside the workspace; NETWORK scoped by task;
DEPLOY and DELETE DATA require approval. zstack-cli authorizes only
managed-doc `install`/`update`/`uninstall` and, via the hook, commits of
plans whose new lines hold.

Repository scripts:

- `scripts/install-git-hooks.sh` — installs the hooks (also embeds the guard core)

Stages call `zstack-cli plan`, `zstack-cli check`, `zstack-cli git` and `zstack-cli pr`; `check` and Land need the `zstack-cli` binary and fail closed without it. `zstack-cli check proof` runs proof commands and keeps each exit code; the check stage stops without it.

## What carries the state

Git-committed markdown alone: plans under `.monows/plans/{active,completed}/*.md`
with the `zhrn-plan` block and the Goal, Phases and Verification, append-only
Log and Validation, and Current State and Next Action sections; ADRs under
`docs/decisions/`; session memory as plain files under `docs/memory/`
(convention). The canonical procedures live under
`skills/stages/<stage>/references/` and are independently installed into
the host. Consumer data stays in the consumer repository. Retained legacy
files are not a fallback for missing skills.

The previous derived database was an index whose only consumer — the CLI
lifecycle surface deleted above — is gone. What it was, why it was removed,
and where consumers should pin: see the v0.15 section of
`git show cli/v0.41.0:CHANGELOG.md`, the archive of record for this removal.

## Skill-owned procedure migration

The binary does not distribute playbooks. In a repository that still holds
installer-created copies, install the six workflow skills before `zstack-cli update`.
Matching installer-created legacy copies are removed; proven saved originals are restored. Edited, unknown or conflicting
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
