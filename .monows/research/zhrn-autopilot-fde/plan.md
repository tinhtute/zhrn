# Plan: pstack's names and principles in zhrn, tuned for the newest models, with formal checks per project

**What ní gets:** a job runs from requirement to production on its own and stops once, before the deploy. Nothing irreversible happens without ní.
**State, 22 Dec 2026:** the scans and the plan are done. No zhrn code, skill or rule has changed yet.
**Next action:** ní answers "Ní decides", then lock step 0 (`audit-edits`), then `to-plan` for each later step.
**Agent time:** about 6 to 9 hours from "start" to the last open, reviewed PR. Tui stops at every open PR, and ní merges.
**Details:** this file is the short version. In the repo, the folder `.monows/research/zhrn-autopilot-fde/` holds the requirements, acceptance commands, tasks, owners and files per PR (`prs/`), and every audit finding with its exact edit (`audits/`).

## What the three audits found
Read-only, 72 records: **25 safe to apply, 18 for ní, 13 to measure first, 16 dropped.** A few appear in two audits.
- **`migrate` (10): almost nothing.** Zhrn has no code that calls Claude, and its agents use family names like `opus`, so they already get the newest models.
- **`prompt-audit` (39): mostly text that is no longer true.** Links to deleted docs, "never blocks" where it does block, and four steps that stop when any other plan is active.
- **`harness-audit` (23): mostly needless stops.** Writers must stop even for choices they could undo, and can't say "my environment is broken".
- **Both sets of edits exist as patches** made on `8e6b5350`: `audits/safe.patch` and `audits/owner.patch`. Tui tried them only in a scratch copy; there, all 1,114 unit tests, the 55 plan-rule checks and the skill and agent checks passed, first with the safe patch and then with both.

## The work: ten small PRs, then a real job
Each line is one plan and one PR. All touch high-risk paths, so each gets a separate reviewer agent.
- **0. `audit-edits`** (20 min): apply the safe patch, plus the owner edits ní says yes to. *Check: the patch's own checks and the full test set pass.*
- **1. `cut-unused`** (1 h 15): delete exactly 43 files, 2,997 lines: `zhrn teamwork` with its tests and playbook (39 files), the `sub-lead` agent, two git guides, one librarian file nothing links to. *Check: the list of deleted files matches the approved hash, and nothing live names them.*
- **2. `pstack-names`** (45 min): 31 files move, no aliases. *Check: no old name is left outside history, and a reinstall over the old names leaves only the new ones.*
- **3a. `core-plan-model`** (1 h): one reader for all plan state. An unknown format version gets refused; today it slips through as "no plan". *Check: zero differences from 0.49.0 on every past plan commit.*
- **3b. `run-contract`** (1 h 30): the plan records how far to go, who decides and who accepts, and can't lock until ní confirms the goal. *Check: a run to production can't close without the deploy yes.*
- **4a. `policy-record`** (20 min): the final shape of the formal-check policy file. It must be right before the first one is committed.
- **4b. `formal-domains`** (1 h): the skill `create-formal-verification-skill` and the first domain, zhrn's installer. *Check: a copy with one broken promise is refused, and the clean copy passes.*
- **5. `principles-in-steps`** (1 h 30): 22 of pstack's 24 principles, each named once in the step it decides. Plans list what runs at once and agent time from past runs. A newer model version triggers a reminder to audit again.
- **6. `sharper-intake`** (1 h): restate A, then one question: build A, or research a deeper A first? Unclear requirements get a prototype, a small TLA+ model, and one plain question per conflict.
- **7. `autonomous-run`** (1 h): replaces `autopilot`. *Check: a scratch job reaches a fake deploy, stops once, deploys nothing, and reports a planted broken environment.*
- **8. `checks-in-step`** (1 h 15): a PR that changes covered code reruns that domain's checks, with or without a plan. *Check: a stale check is refused, a fresh one passes.*
- **9. One real customer job,** picked by ní. No time yet, because there is nothing to base it on.

## Order
- **First:** 0. **Then at once:** 1 and 4a (they share only one README table). **Then:** 2 beside 3a.
- **After 2:** 5 and 4b start. **After 4b's `--only` option:** 6. **After 3b:** 7 and 8.
- One writer at a time in `guard.ts` and `verbs.ts` (3a, 3b, 4a, 5 and 8 all need them). Only the lead edits shared files.
- At most two full test runs at once: alone it took 215 seconds, with five at once 387, and the limit is 300.
- **Last hour:** all branches joined in a scratch copy, and one job runs from requirement to a fake deploy.
- PR times come from similar past PRs (#427 and #444 about 2.8 hours, #447 1.3). They are estimates, and the core is the least certain.

## What changed from the last version
- PR 3 is split in two, because it was too big to review as one.
- The plan format stays at version 1 with new lines. 0.49.0 refuses unknown lines but would let a "version 2" plan through unchecked.
- The audit edits go first, not in PR 5, because the patch fits today's files.

## Names
- **Take pstack's:** `poteto` → `poteto-mode`, `ambition` → `sharpen`, `create-verify` → `create-verification-skill`, and the playbooks `ship` → `shipping`, `perf` → `perf-issue`, `pause` → `pause-safely`, `ambition` → `sharpen`.
- **Same word, different meaning:** our agent `architect` becomes `challenger`.
- **Stay:** the 14 that already match, `retro`, `handoff`, and names pstack doesn't have.

## Not doing
- No copies of pstack's principle files, no model checker of our own, no formal checks outside covered paths.
- No tool goes into a repo before tui reads its licence. Nothing is written to a customer's repo without ní's OK for that repo.
- No release, install or merge by agents during this rewrite.

## Ní decides
**Needed before step 0 can lock**
1. **Lock while `distilled-eval` is still listed as active?** Ní dropped it on 19 Dec, but the lock step stops on any other active plan. Tui suggests yes.
2. **Which owner edits go in?** 14 text edits, in `audits/owner.patch`. Tui suggests yes to all; these loosen or change a rule:
   - H01 (`operator-rules.md:11`): writers may make choices they can undo, and must report them.
   - P2a–d (`brainstorm-lock.md:56`, `to-plan.md:2`, `wayfinder.md:53`, `work.md:5`): another active plan stops a step only when it covers the same work or none is named.
   - H12 (`work-full.md:25`): run the one check that settles a stop condition before stopping.
   - H09 (`verifier.md:17`): the reviewer may also read the two review guides it is sent to.
   - H10, H11 (`work-full.md:29`, `work-swarm.md:9,19`): fewer status rewrites, no warm-up run before parallel work.
   - P9/H19 (`check-review.md:4`): one reviewer unless asked, without a question first.
   - P10, P18 (`work-full.md:31,19`) and P11d, P11e (`AGENTS.md:7,110`): wording only.

**Needed before its own PR**
3. **PR 1: approve the 43 files** (`prs/cut-list.txt`). Tui suggests yes.
4. **PR 2: `/poteto` becomes `/poteto-mode`?** Tui suggests yes, but ní types it a lot.
5. **PR 3b: one visit before merge?** Ní says yes to deploy and accept on the PR's last commit, then the agent merges and deploys. Tui suggests yes, for customer jobs; in this rewrite agents still stop at the open PR.
6. **PR 4b: three domains instead of one, and drop Quint?** Tui suggests yes to both. May the skill also write `.claude/rules/<domain>.md`, uncommitted? Tui suggests yes.
7. **PR 5: a `checkedOn` field in `models.json`** (M8), and keep `model: opus` in four skills (M5b)? Tui suggests yes to both.
8. **PR 6: build scratch prototypes without asking, and install the TLA+ package in the scratch folder only?** Tui suggests yes.
9. **PR 7: fix related problems without asking,** if undoable, needed for the goal, and in their own PR? Tui suggests yes.

**Any time**
10. **Measure effort levels?** About an hour beside other work, and it uses real tokens. Without it, the levels stay as they are.
11. **Replay past jobs with the old and new zhrn** as a deeper final test? Tui suggests yes: about 20 minutes of research first.
12. **Which customer job is the test?**
