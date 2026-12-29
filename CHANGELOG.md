# Changelog

## 0.52.0 — 2026-12-29

### Changed
- **Breaking** — The project is now `zstack` and the command is `zstack-cli`. Install it with `bash scripts/install-zstack-cli.sh`, then run `zstack-cli update` in each managed repository. See [Upgrade from zhrn](README.md#upgrade-from-zhrn) and [#519](https://github.com/tinhtute/zstack/pull/519).
- The updater refreshes managed hooks, the old merge command and unedited CI workflows. Update custom scripts and workflows by hand. Keep `zhrn` available for saved proofs that still call it. [#519](https://github.com/tinhtute/zstack/pull/519)

## 0.51.0 — 2026-12-29

The router skill has its short name back: type `/poteto`. The CLI works as in 0.50.2.

### Changed
- **Breaking:** the router is `/poteto` again, with no alias; 0.50.0 had renamed it to `/poteto-mode`. Its playbooks keep their names. `scripts/reinstall-all.sh` removes the old skill; after a plain `npx skills add`, remove `poteto-mode` yourself. A repository whose `AGENTS.md` lists `skills/poteto-mode/**` needs the new path.

## 0.50.2 — 2026-12-29

Two fixes to how path globs are read. Repeated code in the installer and the plan guard is now shared, with no change in what the commands do.

### Fixed
- `zhrn check risk` refuses an unsupported glob in the Always-review or Review-exempt list on every run. Before, it said nothing when an earlier glob already matched every changed path.
- A path glob whose `@(` or other opener no path can reach, such as `[@(a-[:digit:]b`, matches again as bash does. 0.50.0 refused it as an extended glob. An opener after a bracket that matches nothing, as in `[b-a]@(x)`, counts as one too: that glob is accepted and matches no path.

## 0.50.1 — 2026-12-28

Documents and diagrams only: the CLI, the skills and the playbooks work as in 0.50.0.

- The README covers the upgrade from 0.49.0, the four new skills, git 2.36, and everything `zhrn install` writes: it also writes git hooks, a merge driver and a pull request job, which the README denied before.
- `cli/docs/CONTRACT.md` covers `zhrn check formal`, `zhrn pr may-merge`, and when `install` and `update` refuse a hook.
- The workflow and architecture diagrams use the current names and show the `deslop` step.

## 0.50.0 — 2026-12-26

Update zhrn on every machine and in CI before you commit a plan with it: 0.49.0 refuses a plan with a run contract, a draft, an abandoned plan and a version 2 proof policy. Then update the skills: the ones of 0.50.0 need `zhrn plan lock`, and the ones of 0.49.0 can write a plan without a block, which 0.50.0 refuses.

### Added
- `zhrn check formal --source <path> --synced <sha256>` ties a hand-written model to the files it restates: once one of them changes, the check is stale and fails, without running, until someone compares the two and renews the digest it prints. The installer's lock model is the first one held this way.
- Skill `create-formal-verification-skill` binds one code area to checks that pass on the real code and fail on a broken copy: the checks, a `verify-<domain>` skill, a rule file and a `.monows/proof-policy.json` domain. `onboard` offers it. In this repository the installer is the first such area, and CI runs its checks (`scripts/ci/test-formal-domain.sh`); the formal pilot no longer uses Quint.
- `zhrn plan` holds a run contract: how far a run goes, who decides, who accepts, and their answers, in the plan block.
  - `zhrn plan new <slug> --lane <lane>` without a phase writes a draft; a later `new <slug> --phase ...` adds every phase, once.
  - `zhrn plan lock` prints the Goal, each command that must become a proof and the hash, and writes `until:`, `roles:` and the goal yes only with `--confirm <hash>`. `--by agent` needs an `assumptions:` line in the Goal.
  - `zhrn plan answer goal|deploy|accept yes|no` records an answer for the Goal as it is now; `answer live` runs the check on the running version and records its result.
  - `zhrn plan may-deploy --sha <sha>` exits 0 only when every phase is judged, deploy and accept are yes and nothing but the plan file changed since the approved commits, 4 when that commit is already running. With `--start`, asked right before the deploy, it records the deploy.
  - On a run `until: live`, code that changed after the last gate is not deployed, checked live or closed, even when both people approve it: the last verdict of some phase has to be on exactly that code.
  - One deploy yes covers one deploy: after `--start`, also when the deploy failed, and after a live check, the next one needs a new deploy yes, and the plan closes only on a live check that came after it. A failed live check stands until then too; running it again is refused.
  - On a locked plan, `zhrn plan guard` refuses a changed Goal without a new yes and an acceptance command that is no proof, and a plan `until live` does not close without the deploy, accept and live yes.
  - An answer is declared, not proven: an agent can type one under the owner's role, and only the diff shows it.
  - A plan without a contract works as before.
- `zhrn plan abandon --reason '<why>'` ends a plan the owner drops, whatever its phases say. The plan then moves to `completed/` and no verb writes to it again. 0.49.0 refuses a plan with that line ([#449](https://github.com/tinhtute/zstack/pull/449)).
- Playbook `autonomous-run` replaces `autopilot` and starts on the same word: one job, or a queue of PRs, runs from a confirmed goal until the plan's `until` and stops once, for the yes before a deploy. It then deploys only the approved commit, checks the live version and rolls back when that fails. On the way it fixes a problem outside the goal only when that problem blocks the goal, the fix can be undone, and the fix sits in its own PR. On a run that goes to a merge, that PR merges without the owner once an independent verdict and green CI stand on it. The `autopilot.md` file is gone.
- `zhrn pr may-merge PR --plan <slug>` prints the head to merge when the plan goes `until: merged` or `live` and, at that head, an independent agent gave a full verdict, CI is green, and the judged proofs hold the app verify (class `integration`) and a formal check. A missing one counts as failed. On such a run it replaces the `owner-reviewed` label. With `--fix`, for the PR of a fix the run needed, the verdict and green CI are enough; its plan goes `until: merged`.
- `models.json` records in `checkedOn` which version of each model family the agent instructions were last audited on. `zhrn plan gate --judge-model` with a newer version prints a reminder to audit them; it never blocks, and a bare name such as `opus` prints nothing.
- `agent-time.py` in the `retro` skill reports how long this project's past agents ran, per role: median, 90th percentile and run count, and no number under 5 runs. It reads this repository's logs only, sends nothing and prints no task text.
- Skill `why` answers why code is the way it is from commits, PRs, issues and plans, cites each reason, and says so when the record is silent.
- Skill `architect` sketches two shapes of a change from the caller's side and picks one before any code.
- Skill `deslop` cleans only the lines the current diff added, for code and comments, and keeps the behavior. The `feature`, `bug-fix`, `refactoring` and `perf-issue` playbooks run it between `work` and `check`; delete that one line to turn it off.
- Skill `interrogate` sends adversaries to break a change and reports only findings that a rerun shows, each with its command and output. It fixes nothing and gives no verdict.

### Removed
- **Breaking:** `zhrn teamwork conformance` and its herdr, rex, pi and mock adapters. Trust level L5 and the `sub-lead` agent go with it; the `teamwork` playbook stays, rebuilt on the Supervisor, Lead, Peer (SLP) roles, and `swarm` stays. `scripts/install-agents.sh` renames an installed harness `sub-lead.md` to `sub-lead.md.retired.<timestamp>` and keeps a user's own agent of that name.
- `models.json` no longer has `judgeProfiles`, and the check skill no longer documents `judge_profile:`. `zhrn plan guard` no longer reads that line: a repository whose own `models.json` lists `judgeProfiles` gets no refusal for a profile outside the list.
- The `git` skill's `branch-management.md` and `gh-cli-guide.md` references, and the `librarian` skill's `examples.md`.
- **Breaking:** `think twice` is gone; use `architect`.
- **Breaking:** the `check` skill no longer holds the multi-model panel; ask for `interrogate` with several models. It no longer needs a `full` or high-risk check, and a finding needs a command and its output. `zhrn check panel` merges the reports as before.

### Changed
- **Breaking:** every command but `zhrn plan` and `zhrn check formal` now reads its arguments with Effect's command-line package, so help and usage texts are new. A usage error still exits 2; it prints one or more `error:` lines, the usage line and the help command to use, on stderr. What scripts may notice:
  - `zhrn check proof` takes `-t 5`, `-t=5` or `--timeout 5`, not `-t5`, and reads a flag after a command too, until `--`. Keep `--` before the commands.
  - `zhrn check panel` no longer takes shortened flags (`--bud`), and `--budget` takes plain digits only, not `1_0`, `+5` or a negative number.
  - A flag given twice is refused, and so is an argument a command does not take, such as in `zhrn git scan extra`.
  - `--help` beside other arguments, as in `zhrn check proof false -h`, prints the help, runs nothing and exits 2. `--version` and `-v` are refused after a command.
  - A value that starts with a dash needs `=`, as in `--root=-dir`.
  - These commands start about 20 to 30 ms slower. `zhrn plan`, which the hooks call, is as fast as before.
- `zhrn check proof` and `zhrn check formal` run their commands through one runner on Effect's process module, in place of two copies of the same code. What they print and their exit codes are unchanged, but for `check formal`, which now starts its command through `/bin/sh`, as `check proof` does. A script without a `#!` line runs, and an empty command name or file is a missing tool; both ended in an internal error (exit 3) before. The shell drops environment variables whose name is not a plain identifier, such as `a.b` or an exported bash function. Each call takes about 21 ms longer. The binary now also bundles parts of `@effect/platform-bun` 4.2.2, named in `NOTICE.md`.
- **Breaking:** a path glob in `AGENTS.md` or `.monows/proof-policy.json` that holds an extended glob, `!(`, `@(`, `?(`, `+(` or `*(`, is refused with a message that names it. A plain group such as `app/(group)/**` and an escaped `\@(` match as before. Replace such a glob with one glob per path in a PR of its own, before the next verdict. In a proof policy the owner's line is not needed for that glob, but still for the domain, its class, its checks and its other globs. The guard does not judge whether the new globs cover the same files: read that diff yourself.
- `zhrn check panel` checks a reviewer report with Effect Schema. The reason for a report with a bad status, bad tokens or a bad finding now starts with `bad report:` and names the field; verdicts and exit codes are unchanged. A usage error quotes the wrong value plainly, no longer as Python would. `effect` 4.2.2 is the first package the zhrn binary bundles, so each release archive also holds `NOTICE.md` with its licence.
- **Breaking:** the `zhrn plan` commands and the plan guard need git 2.36 or newer, because they read the repository through one `git cat-file --batch-command` process. An older git is refused with a message that says so. A failing git, and a file whose object is lost or damaged, is now an error, never "no such file".
- The skills name 22 of pstack's 24 principles, each once, in the step it decides; `NOTICE.md` says why two are left out. Both plan templates say which tasks run at once, who owns which files, and the agent time.
- `retro` gives a mistake seen at least twice a fix level, tried in the order architecture, types, lint or CI check, test, docs, and says why each higher level did not fit. The levels map onto the five rungs of `encoding-invariants.md`, so there is one order. A new check for such a mistake is proven on a real past occurrence ([#460](https://github.com/tinhtute/zstack/issues/460)).
- `sharpen` restates your task and asks one question: build it, or research a deeper version first. It skips the question when you name a lens or the task is one small change. `brainstorm` asks only when two readings of the request would give different results, all in one round, and otherwise writes its assumptions into the Goal. Requirements that may clash go through a prototype or a small model in the scratchpad and come back as a plain question. `think` builds a scratchpad prototype without asking.
- **Breaking:** names follow pstack, with no aliases. Skills: `poteto` is `poteto-mode` (type `/poteto-mode`), `ambition` is `sharpen`, `create-verify` is `create-verification-skill`. Playbooks: `ship` is `shipping`, `perf` is `perf-issue`, `pause` is `pause-safely`, `ambition` is `sharpen`. The agent `architect` is `challenger`. `scripts/reinstall-all.sh` removes the old skills and retires the old agent, and keeps a user's own of the same name. A repository whose `AGENTS.md` lists `skills/poteto/**` needs the new path.
- `zhrn plan gate` refuses a same-session verdict on a branch that changes a high-risk path, and `zhrn plan next` suggests an independent judge there, also when the plan names a lower lane. The guard refused such a line already, after it was written; both read committed and staged changes. The guard itself now also counts, in the commits since the fork, the old name of a renamed file, a name git prints quoted (accents, quotes) and every path when `diff.relative` is set.
- **Breaking:** `zhrn plan guard --range` runs the checks of every `.monows/proof-policy.json` domain the range touches, with or without a plan, and refuses (`COVERED:`) when one fails or when all of them together pass 300 s. It runs them on the checked-out tree, so that tree must hold the head and no uncommitted change to covered code; a CI job that runs it needs the domain's checker installed. A commit only names the checks, and `--no-proofs` leaves them to CI. A policy file that does not parse, one of version 1 included, now refuses every range.
- **Breaking:** `zhrn plan guard` refuses a commit that adds or changes a plan without a `zhrn-plan` block, in `active/` and in `completed/`; the rules for the older five-section plans are gone. To convert an active plan, run `zhrn plan migrate --plan <slug>`; if it reports no `base:`, run `zhrn plan baseline` and `zhrn plan base` too; commit. A plan with no phases yet becomes a draft with `zhrn plan new <slug> --lane <lane>`, which keeps its text. A block with a lower lane than the old header is refused; when there is nothing to migrate, `zhrn plan migrate` prints the `new` command with the lane of the plan. An untouched old plan is not refused, and neither is a `README.md` in those folders. Leave an old plan in `completed/` as it is; to change one, move it back to `active/`, migrate it, and end it with `close` or `abandon`.
- **Breaking:** a plan with a run contract, and a draft, need a zhrn newer than 0.49.0 in the hooks, in CI and on every machine that commits them; 0.49.0 refuses such a plan as malformed. Update zhrn first, then lock plans.
- `zhrn plan gate` refuses `--judge same-session` with `--mode full` and on a high-risk plan; the guard refused such a line already, after it was written.
- `zhrn plan next` lists every phase that can run now (`a open, b open; next: ...`), also when another phase is blocked. With one such phase the line is unchanged.
- The skills lock every new plan with a run contract, and `handoff` describes the deploy, accept and live steps.
- **Breaking:** `.monows/proof-policy.json` is version 2: `{"version":2,"domains":[{"name","globs","class","checks"}]}`. On a path a domain matches, an approving gate needs the domain's class, and `zhrn plan guard --range` runs the domain's `checks` itself, so a `zhrn check formal` wrapper around another command no longer satisfies it. Dropping or lowering a domain, glob, class or check needs an owner decision line naming that part, and so does deleting a version 1 file or replacing it with an empty `domains` list. A version 1 file replaced by a version 2 file with at least one domain needs no owner line, even if some old globs are gone. `zhrn plan guard` refuses a version 1 file with the edit that converts it. No policy file still means no requirement.
- **Breaking:** `zhrn runtime detect` drops the `kind` field: the text output no longer prints `(code)` or `(profile)` after the profile name, and `--json` has no `kind`. The pi, rex and herdr operations name the commands to run instead of the removed adapters.
- Every plan verb and the guard refuse a plan whose `zhrn-plan:` format version they do not know, instead of reading it as an old plan.
- `zhrn plan baseline` refuses a closed or abandoned plan, and the guard refuses a hand-resolved merge that drops the other side's `close:` or `abandon:` line ([#449](https://github.com/tinhtute/zstack/pull/449)).
- `zhrn plan guard` is stricter on two points in plans written by hand: the first empty or wrong judge line of a Validation entry decides, with no second try, and the `zhrn plan base` line must be a whole line ([#467](https://github.com/tinhtute/zstack/pull/467)).
- A worker agent settles an open choice itself when it can be undone inside its scope and changes no acceptance line or public behavior; before, it stopped for each one ([#453](https://github.com/tinhtute/zstack/pull/453)).
- Release binaries are built with `--splitting`, so a command loads only its own code ([#454](https://github.com/tinhtute/zstack/pull/454)).
- `scripts/reinstall-all.sh` reports an agent this repository dropped that is still installed.

### Fixed
- The `read` skill's `fetch.sh` recognises a login or bot-check page that is longer than a pipe holds (64 KB); before, it could take one for the article.
- `zhrn plan guard` prints steps that work for a plan moved or copied to `completed/` before `zhrn plan close`; before, it named a command that reads `active/` only.
- `zhrn update` no longer loses a `.monows/WORKFLOW.md` it does not manage, in a repository without an install or after an uninstall gave the file back. It saves the original as `zhrn install` does, so `zhrn uninstall` restores it, and refuses when that would overwrite the file while another original is already saved ([#478](https://github.com/tinhtute/zstack/pull/478)).

## 0.49.0 — 2026-12-21

### Fixed
- `zhrn uninstall` restores a pre-existing `.gitignore` byte for byte (`a` no longer comes back as `a\n`) and keeps a pre-existing empty or whitespace-only `AGENTS.md`; it prints `restored   .gitignore (pre-install original)` ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn install` and `update` refuse an `AGENTS.md` with a BEGIN marker and no END, naming the line, and write nothing; before, the owner's text after the marker was lost ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn install` and `update` check that no two managed paths share one saved name (`a/b` with `a_b` or `a_2Fb`) and refuse if two do; saved names are unchanged ([#447](https://github.com/tinhtute/zstack/pull/447)).
- A `null` manifest gives the ManifestError message, not a raw TypeError ([#447](https://github.com/tinhtute/zstack/pull/447)).
- Transactions: `f` and `f/` (also `f//`, `f/.`) count as one target and are refused together; a failed transaction removes the parent directories it created; a mutation lock whose holder died on the same host is taken over (the lock records pid and host) ([#447](https://github.com/tinhtute/zstack/pull/447)).
- The repository registry is written under a lock with an atomic rename, so concurrent installs no longer lose entries; a writer waits up to 5 s for the lock, then warns ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn plan log`, `baseline` and every Log append refuse a plan with two `## Log` sections, naming the second, and leave the file unchanged ([#447](https://github.com/tinhtute/zstack/pull/447)).
- A plan merge conflict names the first clashing key in sorted order, whichever side comes first; a shortened refusal never splits a surrogate pair ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn check risk` exits 2, as documented, on a glob it refuses; `.monows/proof-policy.json` is a built-in always-review path ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn check formal` and `check proof` send SIGKILL to the process group 3 s after the timeout's SIGTERM ([#447](https://github.com/tinhtute/zstack/pull/447)).

### Changed
- `zhrn plan guard` refuses a proof that cannot fail: it works out the exit status of a plain `&&`/`||`/`;` list and refuses one that is always 0 (`x || true`, `x; exit 0`, `x; echo hi`, `true || x`); pipes, subshells and compound commands keep the old rule. No proof of a completed plan is newly refused ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn plan guard` counts a formal check only when the command word is `zhrn`, `zhrn-dev` or bun running the CLI (`zhrn-anything` no longer counts), reads its options with the same parser as `zhrn check formal`, matches an entry's phase on a word boundary, and re-runs proofs without the caller's `GIT_*` variables ([#447](https://github.com/tinhtute/zstack/pull/447)).
- `zhrn plan --help` lists every proof class ([#447](https://github.com/tinhtute/zstack/pull/447)).
- The commit-msg hook accepts the subjects git writes itself: `Merge `, `Revert "`, `fixup! `, `squash! `, `amend! ` ([#447](https://github.com/tinhtute/zstack/pull/447)).
- The embedded `AGENTS.md` names the `zhrn plan base` exception, with a test that keeps it equal to the repository copy ([#447](https://github.com/tinhtute/zstack/pull/447)).

## 0.48.0 — 2026-12-21

### Added
- `zhrn plan` accepts the proof classes `property`, `model` and `proof` after `integration`, in a `p:` line and in `new`/`amend --classes`; the blocks of completed plans hash to the same bytes as before ([#444](https://github.com/tinhtute/zstack/pull/444)).
- `zhrn check formal [--expect pass|violation] -- <cmd>` runs a checker command without a shell and reports pass, violation, inconclusive, tool missing or spec error, each with its own exit code; `--expect violation` never accepts a missing tool, a timeout or a parse error ([#444](https://github.com/tinhtute/zstack/pull/444)).
- `zhrn plan guard` reads `.monows/proof-policy.json` at the base commit: on the paths it declares, an approving gate needs the required class and a `zhrn check formal --expect pass` and `--expect violation` command pair. A policy that does not parse is refused, a change to the file raises the lane to `high-risk`, and removing or weakening a rule needs an owner decision line. No policy file means no new requirement ([#444](https://github.com/tinhtute/zstack/pull/444)).
- `zhrn install` writes `.github/workflows/zhrn-plan-guard.yml`, which runs `zhrn plan guard --range` over a pull request. An existing file is never overwritten, and `zhrn uninstall` removes only an unchanged copy ([#444](https://github.com/tinhtute/zstack/pull/444)).
- A consumer repository with no `models.json` at the base can close a `high-risk` plan: the guard falls back to the judges list built into the binary. A `models.json` that lists no judges is refused with the edit to make ([#444](https://github.com/tinhtute/zstack/pull/444)).
- A formal-methods pilot checks the `cli/src/` modules with fast-check, Quint and TLA-ts (`bash scripts/ci/test-formal-pilot.sh`); the triage, results and the bugs found are in `.monows/research/tla-ts/README.md` ([#444](https://github.com/tinhtute/zstack/pull/444)).

### Changed
- The consumer pre-push hook re-runs proofs only for a push to the remote's default branch; for a push to any other branch, once the default branch is proven, it calls the guard with `--no-proofs` ([#444](https://github.com/tinhtute/zstack/pull/444)).
- The commit-msg hook accepts breaking-change subjects (`feat!: x`, `feat(scope)!: x`); one fixture list drives the hook test and `zhrn plan guard --trailer` ([#444](https://github.com/tinhtute/zstack/pull/444)).
- Skills: `encoding-invariants.md` orders checks on five rungs (proof, model, property, example, judge) in place of the seven layers, and the check Lane Matrix names the formal classes and the proof policy ([#444](https://github.com/tinhtute/zstack/pull/444)).

## 0.47.0 — 2026-12-19

### Added
- `zhrn plan guard` refuses a self-grant: a change to `AGENTS.md` that adds a Review-exempt path, or removes a path from High-risk or Always-review, needs an owner `decision` line with the exact approval phrase in a plan `## Log` changed by the same diff. A removal that a strictly broader `<prefix>/**` covers needs no line; a prefix with any glob, extglob or brace metacharacter never counts as broader. The installed hook runs the rule from 0.47.0 on.
- Skills CI checks the brief card (`test-brief-card.sh`) and the writing rules (`test-writing-rules.sh`); `validate-skills.sh` warns on a `SKILL.md` over 100 lines and fails one over 160.
- Skills: a trust ladder with degrade rules for swarm work, a brief card with a worked example, a `§ Degrade` section in the check-risk rubric, and an offline upstream intake dry run (`scripts/ci/upstream-*.py`).

### Fixed
- `zhrn plan guard --range` no longer refuses an approval that a later amend in the same range superseded (a gate → amend → gate history in a plan born in the range). Such a line is inert: not judged, its proofs not re-run, and it never counts for `after:`, done or close. An approval superseded by an already committed set is still refused as stale.
- `zhrn plan guard` refuses a proof set that repeats an earlier set's hash when the repeat becomes the phase's current set and the phase's last `v` line is an approval naming that hash, on any side of a merge, so an approval that was never judged cannot come back to life. The set a `v` line names is the highest-seq match, so file order never decides.
- `zhrn plan guard` refuses a merge that drops or changes a `p` or `v` line any merge parent holds (`line of a merge parent changed or removed`), not only a first-parent line. A merge-driver conflict between two lines with the same seq is resolved by rebasing one branch; renumbering a line by hand is refused.

## 0.46.3 — 2026-12-17

### Fixed
- `zhrn check proof` forwards a signal that arrives just as a proof command starts. Before, that signal killed only `zhrn` and left the command running.

## 0.46.2 — 2026-12-17

### Fixed
- `zhrn check risk` exits 2 and prints no facts when any of its `git diff` calls fails (for example a broken `diff.orderFile`); it printed all-clear facts before.
- `zhrn check risk` no longer lets a `-diff` or `binary` attribute in any `.gitattributes` hide a change from the size and test facts. A binary file (a NUL byte near its start) still counts 0, unless the base's `.gitattributes` or the user's `core.attributesFile` sets `diff` on it; a `diff` that only the change sets no longer counts. Needs git 2.41 or newer; an older git exits 2, which makes the verdict needs-review.
- `zhrn check risk` exempts a `package.json` on the Review-exempt list only for a proven version-only bump: the top-level `version` line alone changes, to a later semver, in valid JSON with no repeated key. A script, dependency or mixed edit, an added or deleted file, a mode change and a downgrade now need review, so a Dependabot PR that changes `package.json` does too. Lockfiles, the Dependabot config and other exempt paths are unchanged.
- Skills: the `git` skill's `pr` and `merge` steps stop at the first failed fetch, checkout, pull, merge or push, and stage resolved conflicts by path. The ship playbook merges with the freshly fetched base branch's `Merge method` and refuses an unknown one. `check` and `retro` now describe lane raising and several active plans as `zhrn plan` handles them.
- This repository's pre-commit and pre-merge-commit hooks validate the staged content of every `SKILL.md` outside `scripts/ci/fixtures/`, not the worktree copy, and refuse the commit when that content cannot be read.

### Changed
- This repository's Always-review and High-risk path lists cover `cli/src/check/**`, `cli/src/plan/**`, `cli/src/paths/**` and `skills/poteto/**`.

## 0.46.1 — 2026-12-14

### Fixed
- `zhrn plan` accepts full Git SHA-256 commit ids (64 hex) alongside SHA-1 (40 hex) in `base:`, `v` judged SHA, `close:` and `baseline:` lines, so plans work in a SHA-256 repository. A new guard rule refuses a `v` or `close` line whose commit id is not in the plan base's object format.

### Changed
- Docs and diagrams: `cli/docs/CONTRACT.md` documents `check`, `git`, `pr`, `runtime`, `teamwork` and `plan log`/`baseline`; the architecture and workflow diagrams show the new verbs and the pre-push guard.

## 0.46.0 — 2026-12-14

### Added
- `onboard` skill: assesses a consumer repository, confirms once, then sets up zhrn, the skills, the agents, the harness docs and plan hooks, `## Gate Commands`, `## Exercise` and a verify skill, ending in a ✓/✗ table. It never commits, overwrites consumer text or touches a foreign hook.
- `create-verify` skill: generates or maintains a project-local `verify-<app>` skill (Launch, Doctor, Drive, Evidence, Cleanup, a `features/` map), adapted from pstack. The check stage's exercise step now takes a project verify skill as its first recipe.
- `zhrn plan log <phase>[/<task>] start|done|blocked|decision <text>`: stamps the UTC time and inserts one `## Log` line after the last entry, under the plan lock, leaving the block untouched. `work` now writes `start`, `done`, `blocked` and `decision` entries with it instead of by hand. Needs this release: an older zhrn exits 2 (unknown plan verb).
- `zhrn runtime detect [--json]` and `runtimes.json`: one source for the host profiles (Claude Code, Codex, pi, T3 Code, herdr, rex) that the swarm and teamwork playbooks follow. Inner hosts win when markers nest; `ZHRN_HOST` or `ZHRN_TERMINAL` forces a profile.
- `zhrn teamwork conformance --runtime herdr|rex`: code adapters for herdr (a private server under `/tmp`, one typed line per spawn, kept out of shell history) and rex (one session per agent on the owner's rex server, cleaned up on every path and on a signal). Conformance now types prompts with line breaks and control characters and requires exactly one persisted turn each.

### Fixed
- `handoff` close: `git add` the completed plan after `git mv`, so the close commit carries the close line instead of being refused by the guard.

## 0.45.1 — 2026-12-13

### Fixed
- `zhrn check` drains large reports before it exits instead of cutting them at the pipe buffer.
- Hooks and CI: the push URL fails closed, the live remote HEAD is read, and latency proofs are report-only on GitHub runners.

## 0.45.0 — 2026-12-12

### Added
- `zhrn check risk|panel|proof|worktree`, `zhrn git scan|group`, `zhrn pr state` and `zhrn plan baseline`. They replace eight scripts: `risk-facts.sh`, `panel-merge.py`, `record-check.sh`, `readonly-worktree.sh`, `baseline.sh`, `pr-state.sh`, `scan-staged.sh` and `group-staged.sh`.
- `zhrn plan guard --range <base>..<head> --no-proofs`: every structural rule, no proof re-execution. This repository's pre-push hook uses it for a branch other than the default one; pre-commit, a default-branch push and CI still re-execute. An older zhrn falls back to the full call.

### Removed
- The eight scripts above, deleted with no shim. Stages now call the `zhrn` subcommands.

### Breaking
- The check stage and Land need the `zhrn` binary. Released zhrn 0.44.0 lacks the new subcommands (exit 2, unknown command), so `check` and Land fail closed (needs-review, never auto-merge) until a release carries `zhrn check`: the next release, tagged after this change merges.
- The `git` skill commits only after `zhrn git scan` exits 0 and groups with `zhrn git group`, so without the subcommands it stops instead of committing; teamwork and autopilot ticks stop without `zhrn pr state`.
- Skill-only consumers and unsupported platforms lose `zhrn check`. A rubric change takes effect only after a release.
