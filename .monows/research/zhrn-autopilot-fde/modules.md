# Modules of zstack-cli: what each keeps, and its verdict

The rewrite must keep every behaviour listed here. The list has four parts:

- the 55 plan rules: `scripts/ci/test-plan-invariants.sh`
- every past plan commit and plan file: `cli/tests/replay/plan-history.ts`
- the 30 risk goldens: `cli/tests/replay/risk-history.ts`
- the output, exit code and written files of every command: `cli/tests/replay/commands.ts`. It records every file a case adds, changes or deletes in the repository, the config directory and `TMPDIR`, with the installed hooks, the merge driver and the list of worktrees. It does not look in the home directory or at other files git keeps under `.git`.

`bash scripts/ci/test-behaviour-list.sh --all` runs all four. Without `--all` it checks this file, the frozen answers, the size of `cli/src` and the commands.

## Target size

`cli/src` may hold at most 11,094 lines. The target after the rewrites is about 9,600: the package rewrites are estimated to remove 1,500. That estimate comes from samples, not finished code. The rewrites of the plan modules are not counted, because nobody has measured them.

## Verdicts

- **keep**: small fixes only.
- **rewrite**: replaced from scratch, and the new code must give the answers listed here.
- **delete**: removed, with nothing in its place. No file has this verdict today.

Why each rewrite:

- `plan/gitread.ts`: one long-running git process replaces the hand-written object reader.
- `paths/index.ts`: stays hand-written. The glob package was dropped on the owner's word of 2026-12-27: picomatch misses `app/(group)/**`, `src/[!t]*` and names with a newline, and one glob took 2.4 s.
- `installer/registry.ts`: keeps its own lock. The Effect version was dropped on the owner's word of 2026-12-27: it would replace about ten lines.
- `check/panel.ts`: a schema package replaces the hand-written report parser.
- `check/proof.ts`, `check/formal.ts`: one process runner replaces the two.
- `commands.ts`, `help.ts`, `installer/commands.ts`: a command-line package replaces the flag parsing of `check/index.ts`, `git/index.ts`, `pr/index.ts`, `cli-installer.ts`, `routes.ts` and four commands. Help and usage texts changed; the usage exit code stays 2. The owner said yes to both on 2026-12-27.

`installer/legacy.ts` (244 lines) serves only layouts from v0.40 and older. It can go when the owner decides to stop supporting them.

## Modules

| File | Behaviour it keeps | Check | Verdict |
|---|---|---|---|
| `cli/src/check/child.ts` | Runs one command in its own process group for `check proof` and `check formal`, output merged, and ends the group on a timeout or when zstack-cli is stopped. | `cli/tests/unit/check/child.test.ts` | rewrite |
| `cli/src/check/formal.ts` | Runs one checker and exits 0 pass, 10 violation, 20 timeout, 30 tool missing, 40 spec error. Reports a violation only on a signal the caller declared. Refuses as stale a hand-written model whose named sources have another digest. Kills the process group on timeout. | `cli/tests/unit/check/formal.test.ts`, `cli/tests/unit/check/synced.test.ts`, `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/check/panel.ts` | Merges reviewer reports into one verdict with the same bytes as the recorded goldens. A bad or missing report degrades the panel at exit 0. | `cli/tests/unit/check/panel.test.ts`, `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/check/proof.ts` | Runs each proof through `sh -c`, output merged, all of them even after a failure. Exit 1 if any fails; 124 on timeout, 128 plus signal when killed. No orphan is left after SIGKILL. | `cli/tests/unit/check/proof.test.ts`, `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/check/risk.ts` | Prints the risk facts of a range as JSON: counted lines, risky paths, exempt paths, version-only bumps. Reads the path lists from the base commit. | `cli/tests/unit/check/risk.test.ts`, `cli/tests/replay/risk-history.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/check/worktree.ts` | Creates a detached read-only worktree under TMPDIR, and removes only a linked one at that layout. | `cli/tests/unit/check/worktree.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/cli.ts` | Dispatches each command group before the installer loads, so `zstack-cli plan` pays only for plan code. An unexpected error in a group exits 3. | `cli/tests/unit/cli.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/commands.ts` | Declares every command but `zstack-cli plan`: names, flags, help, version, usage errors. Exit 2 on a usage error. Each command loads only its own code. | `cli/tests/unit/cli.test.ts`, `cli/tests/unit/check/index.test.ts`, `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/git/group.ts` | Prints each staged file with its kind: deps, config, test, docs or code. A lockfile keeps its manifest, a co-located test its source. | `cli/tests/unit/git/git.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/git/scan.ts` | Finds secrets and risky file names in the staged files. Prints file and line, never the value. Exit 1 on a hit, 3 when the search could not run. | `cli/tests/unit/git/git.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/help.ts` | The long help texts of the `check`, `git`, `pr` and `runtime` commands. | `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/installer/check.ts` | Reports managed files that differ from this binary, for one repository or all registered ones. Writes nothing. | `cli/tests/unit/installer/update.test.ts`, `cli/tests/integration/lifecycle.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/installer/ci-template.ts` | Writes the CI workflow only where no file exists, refreshes its own older copy, and removes it only while its bytes are the recorded ones. | `cli/tests/unit/installer/consumer.test.ts`, `scripts/ci/test-plan-consumer.sh` | keep |
| `cli/src/installer/commands.ts` | Runs install, update and uninstall in the repository around the current directory or `--root`. Exit 1 with one `error:` line when one is refused. | `cli/tests/integration/lifecycle.test.ts`, `cli/tests/replay/commands.ts` | rewrite |
| `cli/src/installer/consumer.ts` | Wires five git hooks, one .gitattributes line and the merge driver. Never overwrites or removes a hook zstack-cli did not write or the user edited. | `cli/tests/unit/installer/consumer.test.ts`, `scripts/ci/test-plan-consumer.sh` | keep |
| `cli/src/installer/install.ts` | Installs the managed set, saves originals once, reports active plans. Refuses before any write when a target is blocked. | `cli/tests/unit/installer/install.test.ts`, `cli/tests/integration/lifecycle.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/installer/legacy.ts` | Migrates or cleans the layout from v0.40 and older. Refuses when both layouts exist or a recovery is unsettled. | `cli/tests/unit/installer/legacy.test.ts` | keep |
| `cli/src/installer/manifest.ts` | Reads and writes the base manifest. Refuses unreadable metadata instead of treating it as absent. | `cli/tests/unit/installer/uninstall.test.ts`, `cli/tests/integration/lifecycle.test.ts` | keep |
| `cli/src/installer/ownership.ts` | Records once whether zstack-cli created each file or found it. Keeps malformed rows and treats an ambiguous row as unknown. | `cli/tests/unit/installer/ownership.test.ts` | keep |
| `cli/src/installer/paths.ts` | Names every managed path, and refuses two paths that share one saved-original name. | `cli/tests/unit/installer/paths.test.ts`, `cli/tests/unit/installer/legacy.test.ts` | keep |
| `cli/src/installer/registry.ts` | Keeps the per-user list of repositories under a lock: waits for a live holder, takes over from a dead one, loses no entry. | `cli/tests/unit/installer/registry.test.ts` | keep |
| `cli/src/installer/retirement.ts` | Removes a procedure file zstack-cli no longer ships, only when zstack-cli created it and it is unedited. | `cli/tests/unit/installer/update.test.ts` | keep |
| `cli/src/installer/uninstall.ts` | Removes what install created and restores saved originals. Keeps edited files, consumer lines and unknown bytes. | `cli/tests/unit/installer/uninstall.test.ts`, `cli/tests/integration/lifecycle.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/installer/update.ts` | Refreshes the managed files, never PROJECT.md. Refuses an edited AGENTS.md block without `--force`, a symlink, and text that is not UTF-8. | `cli/tests/unit/installer/update.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/paths/index.ts` | Reads the path lists of AGENTS.md. Matches globs as bash does: `*` crosses `/`, classes, anchored. Throws on a pattern bash itself reads differently per platform. | `cli/tests/unit/paths/paths.test.ts`, `cli/tests/replay/risk-history.ts` | rewrite |
| `cli/src/plan/baseline.ts` | Derives the base from `baseline:` Log lines, lists the gate commands, and finds where a Log line goes. | `cli/tests/unit/plan/baseline.test.ts`, `cli/tests/unit/plan/base.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/block.ts` | Parses and writes the state block byte for byte, and refuses a malformed one with its line. Hashes a proof set. Holds the run contract and its answers. | `cli/tests/unit/plan/block.test.ts`, `cli/tests/unit/plan/contract.test.ts`, `cli/tests/replay/plan-history.ts`, `scripts/ci/test-plan-invariants.sh` | keep |
| `cli/src/plan/contract.ts` | The rules of a run contract that the verbs and the guard share: what a Goal needs before it is confirmed, that every acceptance command is a current proof, which answers a close needs, that the live commit is the approved one, and that it was checked after the last deploy yes. | `cli/tests/unit/plan/contract-rules.test.ts`, `cli/tests/unit/plan/stop.test.ts`, `cli/tests/unit/plan/contract-guard.test.ts` | keep |
| `cli/src/plan/gitread.ts` | Reads objects, refs and the index through one long-running git process, in every repository layout; a failing git or a damaged object is an error, never "absent". | `cli/tests/unit/plan/gitread.test.ts`, `cli/tests/replay/plan-history.ts` | rewrite |
| `cli/src/plan/guard.ts` | Refuses a staged diff or range that edits plan state by hand, lowers a lane, breaks append-only history, grants itself an exemption, weakens the proof policy without an owner decision, approves without a class the policy demands, or cites a failing proof. Over a range it runs the checks of every policy domain the range touches, with or without a plan, and refuses when one fails. Refuses a plan without a block that is added or changed, and a contract whose Goal, until, roles, answers or acceptance commands do not hold together. | `cli/tests/unit/plan/guard.test.ts`, `cli/tests/unit/plan/contract-guard.test.ts`, `cli/tests/unit/plan/covered.test.ts`, `cli/tests/unit/plan/raised-lane.test.ts`, `cli/tests/unit/plan/no-block.test.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/replay/plan-history.ts`, `scripts/ci/test-plan-invariants.sh` | keep |
| `cli/src/plan/index.ts` | Sends `zstack-cli plan` to a verb, guard or merge. Exit 0, 1 refused, 2 usage, 4 when may-deploy finds the commit already running. | `cli/tests/replay/commands.ts`, `cli/tests/unit/plan/verbs.test.ts` | keep |
| `cli/src/plan/merge.ts` | Merges two sides of a plan: block lines by key, the same result in any order, body through git. Refuses two different lines with one key, and answers given on both sides. | `cli/tests/unit/plan/merge.test.ts`, `scripts/ci/test-plan-merge.sh`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/migrate.ts` | Builds a block from the old plan shape without touching the original text. Reports what the old text does not say. | `cli/tests/unit/plan/migrate.test.ts`, `cli/tests/replay/plan-history.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/model.ts` | The one reader of plan state: the block, then Goal, Log and Validation on first use. Tells which phase is ready, blocked or done, and names an unknown format version. Hashes the run contract, tells whether an ask has a current yes, who may answer it, what changed since the deploy and accept answers, and what the last deploy yes was used for. | `cli/tests/unit/plan/model.test.ts`, `cli/tests/unit/plan/contract.test.ts`, `cli/tests/unit/plan/one-reader.test.ts`, `cli/tests/unit/plan/unsupported.test.ts`, `cli/tests/replay/plan-history.ts` | keep |
| `cli/src/plan/policy.ts` | Reads the version 2 proof policy and refuses any other shape, a version 1 file with the edit that converts it. Says which domains the changed paths match, whose checks a range has to pass again, which classes a proof set lacks and what a new policy takes away. Parses the options of `zstack-cli check formal`. | `cli/tests/unit/plan/policy.test.ts`, `cli/tests/unit/plan/guard.test.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/refuse.ts` | Prints each refusal as one line: field, rule, one valid next command. | `cli/tests/unit/plan/refusals.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/select.ts` | Finds the active plans, and asks for `--plan` only when there are several. | `cli/tests/unit/plan/select.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/trailer.ts` | Writes and checks the `Plan:` commit trailer and the conventional subject. An answer is named after its ask, a plan without phases "goal". | `cli/tests/unit/plan/trailer.test.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/plan/types.ts` | Holds the allowed lanes, verdicts, modes, judges, proof classes, run ends and asks. | `cli/tests/unit/plan/block.test.ts`, `cli/tests/unit/plan/contract.test.ts`, `cli/tests/replay/plan-history.ts` | keep |
| `cli/src/plan/verbs.ts` | Runs each plan verb: new, next, status, gate, amend, close, abandon, block, unblock, migrate, base, log, baseline, lock, answer, may-deploy. Writes atomically under a lock and only after every check passes. Next lists every phase that can run now. The live answer comes from the check it runs, and one deploy yes covers one deploy, which `may-deploy --start` records. | `cli/tests/unit/plan/verbs.test.ts`, `cli/tests/unit/plan/lock.test.ts`, `cli/tests/unit/plan/stop.test.ts`, `cli/tests/replay/commands.ts`, `cli/tests/replay/plan-history.ts`, `scripts/ci/test-plan-invariants.sh` | keep |
| `cli/src/pr/may-merge.ts` | Prints the head of a pull request an agent may merge without the owner's label, else one refusal per missing check. | `scripts/ci/test-autonomous-run.sh`, `cli/tests/unit/pr/may-merge.test.ts` | keep |
| `cli/src/pr/state.ts` | Prints one row per pull request, in argument order, with its check counts. One failed read gives an ERROR row and exit 1. | `cli/tests/unit/pr/pr.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/projection/documents.ts` | Replaces only the marked AGENTS.md block, refuses an unclosed marker, and embeds the workflow byte for byte. | `cli/tests/unit/projection/documents.test.ts`, `cli/tests/unit/docs/agents-mirror.test.ts` | keep |
| `cli/src/runtime/cli.ts` | Parses `zstack-cli runtime detect` and prints text or JSON. Usage error: exit 2. | `cli/tests/unit/runtime/detect.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/runtime/detect.ts` | Finds host and terminal from environment markers, inner host first. `ZHRN_HOST` and `ZHRN_TERMINAL` override; an unknown name is refused. | `cli/tests/unit/runtime/detect.test.ts`, `cli/tests/replay/commands.ts` | keep |
| `cli/src/runtime/profile.ts` | Checks the profile data and names the field that failed. | `cli/tests/unit/runtime/profile.test.ts` | keep |
| `cli/src/runtime/runtimes.json` | States every operation of each supported host, or why it is unsupported. | `cli/tests/unit/runtime/profile.test.ts` | keep |
| `cli/src/transaction/plan.ts` | Writes a set of files all or nothing, inside the repository root only, under a lock. Rolls back on failure and records the recovery. | `cli/tests/unit/transaction/plan.test.ts`, `cli/tests/integration/lifecycle.test.ts` | keep |
| `cli/src/types.d.ts` | Lets TypeScript import Markdown as text. | `cli/tsconfig.json` through `bun run typecheck` | keep |
| `scripts/ci/bench-plan-latency.sh` | Measures each plan verb against a hello binary, both built with the release flags, and gates the difference. | `scripts/ci/bench-plan-latency.sh` with `--selftest` and `--flags-selftest` | keep |
| `scripts/ci/bench-plan.sh` | Rebuilds the replay plans and checks the before table, the effort limit and the output-size limit. | `scripts/ci/bench-plan.sh` with `--check` | keep |
| `scripts/ci/bundle.pl` | Packs a fixture tree into one file and unpacks it byte for byte. | `scripts/ci/test-skill-scripts.sh`, `scripts/ci/validate-skills.sh` | keep |
| `scripts/ci/fixtures/bad-skill/SKILL.md` | Input: a skill that must be refused. | `scripts/ci/validate-skills.sh`, `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/fixtures/brief-card/missing-done-check.md` | Input: a brief without its done check; refused. | `scripts/ci/test-brief-card.sh` | keep |
| `scripts/ci/fixtures/conventional-subjects.tsv` | Input: commit subjects, accepted and refused. | `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/fixtures/notice-pin/borrowed-fields.md` | Input: a notice with the fault "borrowed fields"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/commit-is-version.md` | Input: a notice with the fault "commit is version"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/dropped-row.md` | Input: a notice with the fault "dropped row"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/no-commit.md` | Input: a notice with the fault "no commit"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/no-copyright.md` | Input: a notice with the fault "no copyright"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/unlisted-row.md` | Input: a notice with the fault "unlisted row"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/notice-pin/untracked-path.md` | Input: a notice with the fault "untracked path"; refused. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/fixtures/self-grant/AGENTS.md` | Input for the self-granted exemption cases: AGENTS. | `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/fixtures/self-grant/plan.md` | Input for the self-granted exemption cases: plan. | `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/fixtures/skill-cap/hard-cap/SKILL.md` | Input: a skill over the hard size limit; refused. | `scripts/ci/validate-skills.sh` | keep |
| `scripts/ci/fixtures/skill-cap/soft-cap/SKILL.md` | Input: a skill over the soft size limit; warned. | `scripts/ci/validate-skills.sh` | keep |
| `scripts/ci/fixtures/skills.bundle` | Input: packed skills with good and bad metadata. | `scripts/ci/validate-skills.sh`, `scripts/ci/test-skill-scripts.sh` | keep |
| `scripts/ci/fixtures/upstream-ledger/bad-date.md` | Input: a ledger with the fault "bad date"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/upstream-ledger/duplicate-sha.md` | Input: a ledger with the fault "duplicate sha"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/upstream-ledger/no-notice-row.md` | Input: a ledger with the fault "no notice row"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/upstream-ledger/no-separator.md` | Input: a ledger with the fault "no separator"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/upstream-ledger/no-verdict.md` | Input: a ledger with the fault "no verdict"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/upstream-ledger/rows-after-blank.md` | Input: a ledger with the fault "rows after blank"; refused. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/fixtures/writing-rules/bad-e1-no-pointer.md` | Input: text that breaks rule E1; refused. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/fixtures/writing-rules/bad-e2-number.md` | Input: text that breaks rule E2; refused. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/fixtures/writing-rules/bad-e3-first-person.md` | Input: text that breaks rule E3; refused. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/fixtures/writing-rules/bad-e4-person.md` | Input: text that breaks rule E4; refused. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/fixtures/writing-rules/good-handoff.md` | Input: text that follows the rules; accepted. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/fixtures/writing-rules/good-pr-body.md` | Input: text that follows the rules; accepted. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/measure-tests.sh` | Plants one break at a time in scratch copies and records which tests fail; proves that another test catches every break a deleted test caught. | `scripts/ci/measure-tests.sh` with `--self-test` and `--covered` | keep |
| `scripts/ci/plan-invariants.tsv` | Holds the 55 plan rules, each with the proof that shows it. | `scripts/ci/test-plan-invariants.sh`, `cli/tests/unit/ci/plan-invariants.test.ts` | keep |
| `scripts/ci/test-agent-models.sh` | Refuses an agent whose model differs from its tier in models.json, or that has no row there. | `scripts/ci/test-agent-models.sh` | keep |
| `scripts/ci/test-autonomous-run.sh` | A scratch run stops once before a fake deploy, deploys only the approved commit, merges only on four checks and rolls back; each rule is also broken once. | `scripts/ci/test-autonomous-run.sh` with `--selftest` | keep |
| `scripts/ci/test-behaviour-list.sh` | Checks this file, the frozen answers and the size of `cli/src`; `--all` runs the whole list. | `scripts/ci/test-behaviour-list.sh` with `--table-selftest`, `--frozen-selftest` and `--size-selftest` | keep |
| `scripts/ci/test-brief-card.sh` | Checks the brief card, and that a card missing a rule is refused. | `scripts/ci/test-brief-card.sh` | keep |
| `scripts/ci/test-formal-domain.sh` | Checks one formal domain of the proof policy: its checks pass on the real code, fail on a broken scratch copy, and the policy, the verify skill and the rule file name the same globs and commands. | `scripts/ci/test-formal-domain.sh` with `--clean`, `--broken` and `--record` | keep |
| `scripts/ci/test-formal-pilot.sh` | Runs every formal check and its broken variant, or only the modules `--only` names, and checks the triage report. | `scripts/ci/test-formal-pilot.sh` | keep |
| `scripts/ci/test-guards.sh` | Tests the installed git hooks in throwaway repositories: secrets, hollow tests, skills, delegation to the plan guard. | `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/test-install-zstack-cli.sh` | Tests the release installer against stub downloads, refusals included. | `scripts/ci/test-install-zstack-cli.sh` | keep |
| `scripts/ci/test-lint-tools.sh` | Runs knip, shellcheck and actionlint at pinned versions: nothing found here, one planted problem found by each. | `scripts/ci/test-lint-tools.sh` | keep |
| `scripts/ci/test-notice-pin.sh` | Refuses an adapted file without its commit, version, licence and copyright in the notice. | `scripts/ci/test-notice-pin.sh` | keep |
| `scripts/ci/test-plan-consumer.sh` | Installs zstack-cli in a throwaway repository and takes one plan through every hook, then uninstalls. | `scripts/ci/test-plan-consumer.sh` | keep |
| `scripts/ci/test-plan-guard.sh` | Tests the plan guard on staged diffs, trailers and ranges, refused and accepted. | `scripts/ci/test-plan-guard.sh` | keep |
| `scripts/ci/test-plan-invariants.sh` | Runs the proof of every plan rule, and refuses a proof that tests nothing. | `scripts/ci/test-plan-invariants.sh`, `cli/tests/unit/ci/plan-invariants.test.ts` | keep |
| `scripts/ci/test-plan-merge.sh` | Merges plans between two clones, in both orders, and checks the refused clash. | `scripts/ci/test-plan-merge.sh` | keep |
| `scripts/ci/test-reinstall-all.sh` | Tests the reinstall script with stub tools and no real home folder. | `scripts/ci/test-reinstall-all.sh` | keep |
| `scripts/ci/test-skill-scripts.sh` | Tests each skill script with one hit and one miss. | `scripts/ci/test-skill-scripts.sh` | keep |
| `scripts/ci/test-writing-rules.sh` | Checks the writing rules, and that text breaking one is refused. | `scripts/ci/test-writing-rules.sh` | keep |
| `scripts/ci/test-zstack-cli-ts.sh` | Runs typecheck, the unit tests and the release dry run. | `scripts/ci/test-zstack-cli-ts.sh` | keep |
| `scripts/ci/upstream-intake.py` | Prints which adapted files are behind upstream. Reads only, and refuses `--apply`. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/upstream-ledger.py` | Refuses a ledger row with a bad date, a repeated commit, no verdict or no notice entry. | `scripts/ci/upstream-ledger.py` with `--selftest` | keep |
| `scripts/ci/validate-skill.sh` | Refuses a skill with broken frontmatter; warns on the rest. | `scripts/ci/validate-skills.sh`, `scripts/ci/test-guards.sh` | keep |
| `scripts/ci/validate-skills.sh` | Validates every tracked skill, and its own bad fixtures first. | `scripts/ci/validate-skills.sh` | keep |
| `scripts/install-agents.sh` | Installs the agents, backs up a file that differs, retires old names without deleting them. `--retired` only lists those still installed. | `.github/workflows/cli-ci.yml`, job agent-models | keep |
| `scripts/install-git-hooks.sh` | Installs the hooks: plan guard, secret scan, hollow tests, skill validation. Refuses to commit without a recent enough zstack-cli. | `scripts/ci/test-guards.sh`, `scripts/ci/test-plan-invariants.sh` | keep |
| `scripts/install-zstack-cli.sh` | Downloads, verifies and installs a release, and refuses one from before the rename. | `scripts/ci/test-install-zstack-cli.sh` | keep |
| `scripts/reinstall-all.sh` | Reinstalls everything on the machine, then compares every installed file with the repository and reports a retired agent still installed. | `scripts/ci/test-reinstall-all.sh` | keep |
| `scripts/workflow/bun-hollow-tests.ts` | Reports a new test that asserts nothing. | `scripts/ci/test-guards.sh` | keep |

## Allowed differences

A diff that changes `cli/src` and a recorded answer needs one new row here per changed answer. The key is the one the check prints, such as `command:plan-next`. A row counts only in the diff that adds it. Differences in the plan replay go in `cli/tests/replay/plan-history.expected.tsv` instead.

| Key | Reason | PR |
|---|---|---|
| `command:check-formal-usage` | CLI renamed to `zstack-cli` | — |
| `command:check-help` | CLI renamed to `zstack-cli` | — |
| `command:check-none` | CLI renamed to `zstack-cli` | — |
| `command:check-panel-usage` | CLI renamed to `zstack-cli` | — |
| `command:check-proof-usage` | CLI renamed to `zstack-cli` | — |
| `command:check-risk-help` | CLI renamed to `zstack-cli` | — |
| `command:check-risk-unknown-ref` | CLI renamed to `zstack-cli` | — |
| `command:check-risk-usage` | CLI renamed to `zstack-cli` | — |
| `command:check-unknown` | CLI renamed to `zstack-cli` | — |
| `command:check-worktree-remove-layout` | CLI renamed to `zstack-cli` | — |
| `command:check-worktree-remove-usage` | CLI renamed to `zstack-cli` | — |
| `command:check-worktree-usage` | CLI renamed to `zstack-cli` | — |
| `command:git-help` | CLI renamed to `zstack-cli` | — |
| `command:git-none` | CLI renamed to `zstack-cli` | — |
| `command:git-unknown` | CLI renamed to `zstack-cli` | — |
| `command:install` | Managed files and their hashes use the new CLI name | — |
| `command:install-again` | Managed files and their hashes use the new CLI name | — |
| `command:install-unknown-argument` | CLI renamed to `zstack-cli` | — |
| `command:install-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-abandon-closed` | CLI renamed to `zstack-cli` | — |
| `command:plan-amend-same` | CLI renamed to `zstack-cli` | — |
| `command:plan-answer-agent` | CLI renamed to `zstack-cli` | — |
| `command:plan-answer-goal` | CLI renamed to `zstack-cli` | — |
| `command:plan-answer-live-fails` | CLI renamed to `zstack-cli` | — |
| `command:plan-base` | CLI renamed to `zstack-cli` | — |
| `command:plan-base-twice` | CLI renamed to `zstack-cli` | — |
| `command:plan-base-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-baseline-ended` | CLI renamed to `zstack-cli` | — |
| `command:plan-baseline-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-block-twice` | CLI renamed to `zstack-cli` | — |
| `command:plan-block-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-close-open` | CLI renamed to `zstack-cli` | — |
| `command:plan-close-unchecked` | CLI renamed to `zstack-cli` | — |
| `command:plan-close-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-gate-order` | CLI renamed to `zstack-cli` | — |
| `command:plan-gate-own-judge` | CLI renamed to `zstack-cli` | — |
| `command:plan-gate-unknown-phase` | CLI renamed to `zstack-cli` | — |
| `command:plan-guard-block-less` | CLI renamed to `zstack-cli` | — |
| `command:plan-guard-changed-goal` | CLI renamed to `zstack-cli` | — |
| `command:plan-guard-earlier-risky-commit` | CLI renamed to `zstack-cli` | — |
| `command:plan-guard-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-help` | CLI renamed to `zstack-cli` | — |
| `command:plan-lock-no-until` | CLI renamed to `zstack-cli` | — |
| `command:plan-lock-unconfirmed` | CLI renamed to `zstack-cli` | — |
| `command:plan-log-no-section` | CLI renamed to `zstack-cli` | — |
| `command:plan-may-deploy-running` | CLI renamed to `zstack-cli` | — |
| `command:plan-may-deploy-unanswered` | CLI renamed to `zstack-cli` | — |
| `command:plan-may-deploy-used` | CLI renamed to `zstack-cli` | — |
| `command:plan-merge-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-migrate-twice` | CLI renamed to `zstack-cli` | — |
| `command:plan-migrate-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-new-exists` | CLI renamed to `zstack-cli` | — |
| `command:plan-new-no-acceptance` | CLI renamed to `zstack-cli` | — |
| `command:plan-new-no-proof` | CLI renamed to `zstack-cli` | — |
| `command:plan-next` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-blocked` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-done` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-draft` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-no-plan` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-parallel` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-second` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-two-plans` | CLI renamed to `zstack-cli` | — |
| `command:plan-next-waiting` | CLI renamed to `zstack-cli` | — |
| `command:plan-none` | CLI renamed to `zstack-cli` | — |
| `command:plan-status-block-less` | CLI renamed to `zstack-cli` | — |
| `command:plan-unblock-open` | CLI renamed to `zstack-cli` | — |
| `command:plan-unblock-usage` | CLI renamed to `zstack-cli` | — |
| `command:plan-unknown` | CLI renamed to `zstack-cli` | — |
| `command:pr-help` | CLI renamed to `zstack-cli` | — |
| `command:pr-may-merge-usage` | CLI renamed to `zstack-cli` | — |
| `command:pr-none` | CLI renamed to `zstack-cli` | — |
| `command:pr-state-usage` | CLI renamed to `zstack-cli` | — |
| `command:pr-unknown` | CLI renamed to `zstack-cli` | — |
| `command:runtime-detect-usage` | CLI renamed to `zstack-cli` | — |
| `command:runtime-help` | CLI renamed to `zstack-cli` | — |
| `command:runtime-none` | CLI renamed to `zstack-cli` | — |
| `command:runtime-unknown` | CLI renamed to `zstack-cli` | — |
| `command:top-help` | CLI renamed to `zstack-cli` | — |
| `command:top-none` | CLI renamed to `zstack-cli` | — |
| `command:top-unknown` | CLI renamed to `zstack-cli` | — |
| `command:top-version` | CLI renamed to `zstack-cli` | — |
| `command:uninstall-usage` | CLI renamed to `zstack-cli` | — |
| `command:update` | Managed files and their hashes use the new CLI name | — |
| `command:update-check-drift` | CLI renamed to `zstack-cli` | — |
| `command:update-edited-doc` | Managed files and their hashes use the new CLI name | — |
| `command:update-unreadable` | CLI renamed to `zstack-cli` | — |
| `command:update-usage` | CLI renamed to `zstack-cli` | — |
| `command:top-help` | the help no longer lists `zhrn teamwork`, which is removed | #455 |
| `command:top-none` | same help text | #455 |
| `command:top-unknown` | same help text | #455 |
| `command:plan-help` | the help lists the draft form of `new`, `lock`, `answer`, `may-deploy` and exit code 4, and later `may-deploy --start` | #468 to #470, the PR of one-deploy-yes |
| `command:plan-none` | same help text | #468 to #470, the PR of one-deploy-yes |
| `command:plan-unknown` | same help text | #468 to #470, the PR of one-deploy-yes |
| `command:install` | the installed WORKFLOW.md and AGENTS.md block name the run contract verbs and `migrate`; the manifest holds their new hashes | #468 to #470 |
| `command:install-again` | same texts, in the manifest | #468 to #470 |
| `command:update` | same texts, in the manifest | #468 to #470 |
| `command:update-edited-doc` | same texts | #468 to #470 |
| `command:pr-help` | the help lists `zhrn pr may-merge` and its `--fix` | the PRs of autonomous-run and fix-pr-merge |
| `command:pr-none` | the help lists `zhrn pr may-merge` and its `--fix` | the PRs of autonomous-run and fix-pr-merge |
| `command:pr-unknown` | the help lists `zhrn pr may-merge` and its `--fix` | the PRs of autonomous-run and fix-pr-merge |
| `command:pr-may-merge-usage` | the usage line names `--fix` | the PR of fix-pr-merge |
| `command:plan-next-waiting` | the command that records a person's answer shows `<yes\|no>` instead of a yes | the PR of one-deploy-yes |
| `command:plan-guard-changed-goal` | same | the PR of one-deploy-yes |
| `command:check-formal-usage` | the usage line names `--source` and `--synced` | the PR of checks-in-step |
| `command:check-help` | effect/cli: new help text | the PR of effect-cli |
| `command:check-none` | effect/cli: new help text | the PR of effect-cli |
| `command:check-panel-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:check-proof-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:check-risk-help` | effect/cli: new help text | the PR of effect-cli |
| `command:check-risk-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:check-unknown` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:check-worktree-remove-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:check-worktree-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:git-help` | effect/cli: new help text | the PR of effect-cli |
| `command:git-none` | effect/cli: new help text | the PR of effect-cli |
| `command:git-unknown` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:install-unknown-argument` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:install-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:pr-help` | effect/cli: new help text | the PR of effect-cli |
| `command:pr-may-merge-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:pr-none` | effect/cli: new help text | the PR of effect-cli |
| `command:pr-state-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:pr-unknown` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:runtime-detect-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:runtime-help` | effect/cli: new help text | the PR of effect-cli |
| `command:runtime-none` | effect/cli: new help text | the PR of effect-cli |
| `command:runtime-unknown` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:top-help` | effect/cli: new help text | the PR of effect-cli |
| `command:top-none` | effect/cli: new help text | the PR of effect-cli |
| `command:top-unknown` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:uninstall-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |
| `command:update-usage` | effect/cli: new usage error text, same exit code 2 | the PR of effect-cli |

These rows are the only recorded answers that differ from the baseline `c06c0470`. Three more changes since then have no recorded answer: the command `zhrn teamwork` is gone (#455), the text of `zhrn runtime detect` no longer prints a kind (#455), and `zhrn plan guard` reads version 2 of the proof policy and refuses version 1 (#464). The plan replay lists two more, with their counts, in `plan-history.expected.tsv`: a plan without a block is refused, and `next` lists every phase that can run now (#468 to #470).

## Size overruns

Each row allows that many lines above the ceiling, for as long as the path exists.

| Path | Lines | Reason | Paid back by |
|---|---|---|---|
| `cli/src/plan/verbs.ts` | 34 | what is left of the run contract (783 lines of `cli/src/plan`), `may-merge` and three smaller additions, 1,130 lines in all, after the CLI moved onto packages | the owner's call on `installer/legacy.ts` |
