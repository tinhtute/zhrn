# Plan: a smaller zhrn that runs a job on its own, with formal checks per project

> **Old record, checked against `master` on 2026-12-27. Do not run the steps under Order again.** The code work is done and merged, in #449 to #498; the table under Order names the PR of each step.
>
> Two things are left, and ní decides both: the real job with a deploy (step 9), and the release. The version is 0.50.0 since #479, but the tag `cli/v0.50.0` does not exist yet.
>
> The text below is the plan as written on 24 Dec 2026. Only the notes dated 2026-12-27, the table and the answers under "Ní decides" are newer.

**What ní gets:** a job runs from requirement to production on its own and stops once, before the deploy. Less code, the same behaviour, more checks by machine.
**What it can't promise:** the deploy yes is a line in the plan. The CLI can't tell who typed it, so an agent could type it itself. The line is visible in the PR.
**Agent time:** the eleven PRs of the first version were estimated at 6 to 9 hours. PRs 1b, 1c and 3c, the module rewrites, the added checks in 3b, 4b and 7, and ní's merges and two releases come on top, with no estimate yet.
**Details:** this file is the short version. In the repo, the folder `.monows/research/zhrn-autopilot-fde/` holds the requirements, acceptance commands, tasks, owners and files per PR (`prs/`), and every audit finding with its exact edit (`audits/`).

## Three rules for the whole rewrite

**1. Less code, same behaviour**
- Per module, ask which behaviour it keeps. None: delete it. A new version would be shorter: write the new one instead of patching the old.
- The list of behaviours is fixed first (PR 1b): the 55 plan rules, the replay of past plan commits, the 30 risk goldens, and the output and exit code of each command.
- A PR that rewrites code does not change that list. An intended change of behaviour is written down and gets its own PR.
- Tests and scripts get cleaned too (PR 3c): break the code on purpose, see which test catches it, and delete tests that only repeat others.
- At the end `cli/src` must be smaller than its 12,271 lines at `2eeffd6c`. The exact target is set after PR 1b measures.
- **Why a ceiling is needed:** PR 1 takes about 3,000 lines out of the whole repo, but the estimates for PRs 2, 4b, 5, 6, 7 and 8 add about 1,675 back. PRs 1b, 3a, 3b, 3c and the module rewrites have no size estimate.
- **Proposed, for ní to settle before PR 1b:** a ceiling for `cli/src` of 11,094 lines, its size once `zhrn teamwork` is gone, checked by a script in CI. A PR that goes over it says why, and which later PR pays it back. The stretch target is 9,000 lines. It is a goal, not a measurement.
- `cli/src/plan` is 5,168 lines, almost half of what is left after PR 1, so 3a and 3b decide the result.
- **This rule is wrong if** `cli/src` gets under the ceiling only by dropping a behaviour on the list.

**2. More verification, per customer repo**
- Two verify skills per repo: one drives the real app (`create-verify` makes it today), one is formal (PR 4b makes it, called from `onboard`).
- TLA+ is the shared language, but each model is written for that repo's own rules, and only where there is state, order, retry or concurrency.
- Every repo uses one checker, TLA-ts with a pinned version, and nothing needs Java. In a TypeScript repo it checks the code itself. In any other language the model is a plain TLA+ file (`.tla` and `.cfg`), and zhrn runs the checker from outside, so the repo installs nothing.
- The fallback is `everystate`: one native binary written in Rust that reads the same files. It comes in only if TLA-ts proves too slow or wrong on a real model. The first model of the trial app runs through both; if they disagree, the work stops until we know why.
- Each model comes with property tests on the real code, and with a deliberately broken variant the check must catch.
- PR 8 runs these checks on every PR. A missing or failing check blocks.
- The files are committed in the customer's repo, after ní's OK once per repo.

**3. The agent runs, and waits for people less**
- Every human wait that goes gets a machine check in its place.
- A clear request: the agent sets the goal itself, records its assumptions, and runs. It asks only when two readings would give different results, with all questions in one round.
- Merge: an independent agent's approval plus green CI, app verify and formal checks replace the `owner-reviewed` label (PR 7).
- A failure: the agent fixes and reruns, at most twice per unit as today, then reports to ní.
- Deploy or release: one yes from ní, bound to the approved commit. That yes also covers the merge. Then the agent checks the live version and rolls back on failure.
- People are still needed for logins, permissions and work on the customer's side.

## Packages instead of our own code
Decided by ní on 24 Dec 2026. Details, measurements and sources: `prs/01c-packages.md`.

> **2026-12-27: ní dropped two rows.** `picomatch` is not used, and the lock in `installer/registry.ts` stays zhrn's own code. The reasons are in [modules.md](modules.md), "Verdicts". So there are two runtime dependencies, not three.

| Own code | Replaced by |
|---|---|
| reading files from git for a plan | one long-running `git cat-file`, no package |
| checking a reviewer panel's report | Effect `Schema` |
| the two runners that stop a command after a time limit | `effect/process` |
| matching path patterns | ~~`picomatch`~~ dropped 2026-12-27 |
| lock, wait and retry | ~~Effect core~~ dropped 2026-12-27 |
| flag parsing outside `zhrn plan` | `effect/cli` |

- **Three runtime dependencies, exact versions:** `effect` and `@effect/platform-bun` 4.2.2, `picomatch` 4.0.7. Today zhrn has none.
- **Three tools for CI:** `knip` finds unused code, `shellcheck` checks the shell scripts, `actionlint` checks the workflows. A person or agent reviews each `knip` hit before anything is deleted.
- **Gain:** about 1,500 lines, which would bring `cli/src` from 11,094 to about 9,600. An estimate from samples.
- **The latency check was measuring the wrong thing.** It builds with bytecode, and releases don't. PR 1c makes it build what we release, and the limit goes from 15 to 25 ms.
- **Effect stays out of `zhrn plan` for now.** On a release build, the new git reader and Effect core together take 25.0 to 27.0 ms, even with the faster build PR 1c proposes. The reader alone takes 22.5 to 23.3.
- **Three behaviours change on purpose,** each in its own PR: patterns such as `!(…)` are refused, a malformed panel report gets a different reason text, and help and usage text outside `zhrn plan` changes.

## What the three audits found
Read-only, 72 records: **25 safe to apply, 18 for ní, 13 to measure first, 16 dropped.** A few appear in two audits.
- **`migrate` (10): almost nothing.** Zhrn has no code that calls Claude, and its agents use family names like `opus`, so they already get the newest models.
- **`prompt-audit` (39): mostly text that is no longer true.** Links to deleted docs, "never blocks" where it does block, and four steps that stop when any other plan is active.
- **`harness-audit` (23): mostly needless stops.** Writers must stop even for choices they could undo, and can't say "my environment is broken".
- **Both sets of edits exist as patches** made on `8e6b5350`: `audits/safe.patch` and `audits/owner.patch`. Both still apply to `2eeffd6c`. Tui tried them only in a scratch copy of `8e6b5350`; there, with both applied, all 1,114 unit tests, the 55 plan-rule checks and the skill and agent checks passed.

## The work: fourteen small PRs, then a real job
Each line is one plan and one PR. All touch high-risk paths, so each gets a separate reviewer agent. A time in brackets is the first version's estimate, before the changes above.
- **0. `audit-edits`** (done, PR #453): apply the safe patch and all 14 owner edits, and fix `NOTICE.md:21` to match H01. *Check: the patch's own checks and the full test set pass.*
- **1. `cut-unused`** (1 h 15, approved 23 Dec): delete exactly 43 files, 2,997 lines: `zhrn teamwork` with its tests and playbook (39 files), the `sub-lead` agent, two git guides, one librarian file nothing links to. *Check: the list of deleted files matches the approved hash, and nothing live names them.*
- **1b. `behaviour-list`** (no estimate): fix the list of behaviours, and give every module a verdict: keep, delete or rewrite. *Check: the list passes on today's code and fails on a broken copy.*
- **1c. `released-latency`** (no estimate): the latency check builds the same way as a release, with a limit of 25 ms. *Check: it passes on today's code and fails on a copy slowed on purpose.*
- **2. `pstack-names`** (45 min): 31 files move, no aliases. *Check: no old name is left outside history, and a reinstall over the old names leaves only the new ones.*
- **3a. `core-plan-model`** (1 h): one reader for all plan state, and duplicate functions merged. An unknown format version gets refused; today it slips through as "no plan". *Check: zero differences on every past plan commit.*
- **3b. `run-contract`** (1 h 30): the plan records how far to go, who decides and who accepts. The reader for old-shape plans goes. *Check: a run to production can't close without the deploy yes on the approved commit and a passing check of the live version.*
- **3c. `test-cleanup`** (no estimate): delete tests and scripts that only repeat others, and add `knip`, `shellcheck` and `actionlint` to CI. *Check: every planted break that was caught before is still caught.*
- **4a. `policy-record`** (20 min): the final shape of the formal-check policy file. It must be right before the first one is committed.
- **4b. `formal-domains`** (1 h): the skill `create-formal-verification-skill`, zhrn's installer as the first domain, and the run flow of 3b as zhrn's first TLA+ domain. Quint goes. *Check: a copy with one broken promise is refused, and the clean copy passes.*
- **5. `principles-in-steps`** (1 h 30): 22 of pstack's 24 principles, each named once in the step it decides. Plans list what runs at once and agent time from past runs. A newer model version triggers a reminder to audit again.
- **6. `sharper-intake`** (1 h): a clear request runs without a question. An unclear one gets a prototype, a small TLA+ model, and one round of plain questions. `sharpen` still offers a deeper A.
- **7. `autonomous-run`** (1 h): replaces `autopilot`, and lets a run merge on machine checks. *Check: a scratch job stops once before a fake deploy, refuses any commit but the approved one, rolls back a bad deploy, and reports a planted broken environment.*
- **8. `checks-in-step`** (1 h 15): a PR that changes covered code reruns that domain's checks, with or without a plan. *Check: a stale check is refused, a fresh one passes.*
- **Module rewrites:** 3a and 3b rewrite the plan modules. The package replacements are seven more small PRs after 3c, in the order given in `prs/01c-packages.md`. Any other module PR 1b marks "rewrite" gets its own small PR after 3c, so the final count is known only after 1b.
- **9. One real job in a real app.** `zbrain` unless ní picks another. No time yet, because there is nothing to base it on.

## Order

> **Done. Do not run this list again.** Only the trial (item 10) and the release are left. Items 3 and 7 did not happen: the newest release is still 0.49.0.

| Step | Merged in |
|---|---|
| 0 `audit-edits` | #453 |
| 1 `cut-unused` | #455 |
| 1b `behaviour-list` | #466 |
| 1c `released-latency` | #454 |
| 2 `pstack-names` | #490 |
| 3a `core-plan-model` | #467 |
| 3b `run-contract` | #468, then #486 |
| 3c `test-cleanup` | #487 |
| 4a `policy-record` | #464 |
| 4b `formal-domains` | #475, #480, #482 |
| 5 `principles-in-steps` | #492 |
| 6 `sharper-intake` | #491 |
| 7 `autonomous-run` | #483, #484, #485 |
| 8 `checks-in-step` | #488 |
| Module rewrites | `git-reader` #493, `glob-refusal` #494, `panel-schema` #495, `proof-runner` #496 and #497, `effect-cli` #498; `glob-picomatch` and `effect-lock` dropped |
| 9 the real job | open, ní decides |

The order as planned:

1. **0**, alone.
2. **1 and 4a** at once (they share only one README table). Beside them, a read-only measurement of which tests catch what, for 3c.
3. **Ní releases and installs.** 0.49.0 refuses the policy file that 4b commits, and after that every plan gate commit.
4. **1b and 1c** at once.
5. **2 and 3a** at once.
6. **3b.**
7. **Ní releases and installs.** The older version refuses plans in the new form.
8. **3c, 4b and 7** at once, then the module rewrites.
9. **8, 6 and 5.** 6 needs 4b's `--only` option. 5 waits for 7's edits to `work-full.md` and `work-swarm.md`.
10. **The trial on a real app.**

- One writer at a time in `guard.ts` and `verbs.ts` (3a, 3b, 4a, 5 and 8 all need them). Only the lead edits shared files.
- At most two full test runs at once: alone it took 215 seconds, with five at once 387, and the limit is 300.
- Before the trial, one job runs from requirement to a fake deploy on the finished `master`.
- Agents stop at every open PR, and ní merges.
- PR times come from similar past PRs (#427 and #444 about 2.8 hours, #447 1.3). They are estimates, and the core is the least certain.

## The real job
- Any app can be the trial if it has all three: a place where state, retry or concurrency goes wrong easily; a deploy or release that can be rolled back; and ní's OK to commit the verify files there.
- "Production" is settled before the trial. For a web app it is the live version; for a command-line tool it is a release people can install. Either way the version must be the approved commit.
- Until ní picks another, it is `zbrain`, with a job that touches revoking a claim. The next three points are about `zbrain` only.
- `zbrain` is written in Rust, and its `AGENTS.md` forbids bringing in Node or TypeScript. So the repo holds only the `.tla` and `.cfg` files, zhrn runs TLA-ts on them from outside, and proptest checks the Rust code.
- First model: the life of a claim (draft, approved, superseded, revoked), with a crash in the middle of a revoke. The rule: a revoked claim is never trusted again.
- The step where the owner approves a claim in person is `zbrain`'s own behaviour, and it stays.
- Before the trial, ní picks the app and one real job there to hand over whole.

## What changed from the last version
- "Cut only what sessions show is unused" became a redesign from first principles, with the behaviours fixed first. That adds PRs 1b and 3c.
- Formal checks are written per customer repo and committed there, with TLA-ts as the one checker for every language (decided 2026-12-23; before that, TLC on Java was planned for repos not in TypeScript).
- A clear request no longer waits for ní to confirm the goal, and a merge no longer waits for ní's label once this rewrite is done.
- The deploy yes is bound to one commit, and a run closes only after a check of the live version.
- Two releases are part of the order.
- Well-known packages replace some of zhrn's own code (decided 2026-12-24). That adds PR 1c and seven module rewrites.
- From the research, 3b takes the ready set (`next` lists every phase that can run) and 7 takes the stand-ins for outside services. `plan asks` is dropped: with one round of questions, the `a:` lines are enough.

## Names
- **Take pstack's:** `poteto` → `poteto-mode`, `ambition` → `sharpen`, `create-verify` → `create-verification-skill`, and the playbooks `ship` → `shipping`, `perf` → `perf-issue`, `pause` → `pause-safely`, `ambition` → `sharpen`.
- **Same word, different meaning:** our agent `architect` becomes `challenger`.
- **Stay:** the 14 that already match, `retro`, `handoff`, and names pstack doesn't have.

## Not doing
- No copies of pstack's principle files, no model checker of our own, no formal checks outside covered paths.
- No tool goes into a repo before tui reads its licence. Nothing is written to a customer's repo without ní's OK for that repo.
- TLA-ts's licence was read: MIT, but written permission is needed to sell it or host it as a paid service, and to use it as data or input for training, evaluating or improving AI models. `everystate`'s was read: plain MIT. proptest's is not read yet.
- No release, install or merge by agents during this rewrite.

## Ní decides
**Answered:** `distilled-eval` is closed (#449), all 14 owner edits go in, Quint goes, the 43 files of PR 1 go (`prs/cut-list.txt`), the trial may be on an app other than `zbrain`, and zhrn uses the packages above with a 25 ms latency limit.

**Answered since, as `master` shows on 2026-12-27**
1. **PR 1b: the ceiling for `cli/src`?** Yes, 11,094 lines (#466). The target became about 9,600 instead of 9,000. `cli/src` now has 11,128 lines, and the 34 above the ceiling are listed in [modules.md](modules.md), "Size overruns".
2. **PR 2: `/poteto` becomes `/poteto-mode`?** Yes, with no alias (#490).
3. **PR 3b: one visit before merge?** Yes (#468). The deploy yes stays a line an agent could type. No signature was built.
4. **PR 4b: `risk` as a third domain?** Yes (#480). The skill also writes `.claude/rules/<domain>.md`, after the OK per repo.
5. **PR 5: a `checkedOn` field in `models.json`?** Yes (#492). The four skills of M5b still say `model: opus`.
6. **PR 6: scratch prototypes and the TLA+ package without asking?** Yes, in the scratch folder only (#491).
7. **PR 7: fix related problems without asking?** Yes, if the problem blocks the goal, the fix can be undone and it has its own PR (#484). That PR may merge on an independent review and green CI (#485).
8. **PR 1c: build releases with `--splitting`?** Yes (#454).
9. **`effect-lock`?** Dropped. Effect stays out of `zhrn plan`, and the limit stays 25 ms.
10. **`effect-cli`: may help and usage text change?** Yes (#498). The usage exit code stays 2.

**Still open**
1. **Trial: which app, and which job?**
2. **The release:** ní's yes to tag `cli/v0.50.0`.

**Optional, with no answer on `master`**
1. **Measure effort levels?** About an hour beside other work, and it uses real tokens. Without it, the levels stay as they are.
2. **Replay past jobs with the old and new zhrn** as a deeper final test? Tui suggests yes: about 20 minutes of research first.
