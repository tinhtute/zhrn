# Playbook: work (swarm)
Loaded by [work-full.md](work-full.md) step 4 when a wave runs tasks on sub-agents. The main agent owns every worker's output: it frames, briefs, integrates and verifies. Workers never merge, rebase, force-push, or edit outside their scope; the one exception, a PR owner rebasing and force-pushing only its own branch, is stated after the brief template.
## When to fan out
- Only tasks the plan marks independent. Phases that `zstack-cli plan next` lists together wait for nothing, but may still share files: check their write sets too. Work one agent finishes in the session runs sequentially; prefer fewer, broader workers over many thin ones.
- Shape: **partition** (disjoint slices, all required), **race** (N workers on one identical brief; declare `first pass`, `rank all` or `best-of` before spawning), or **review panel** (read-only reviewers on one diff).
- State the done predicate for the wave before spawning: what each worker returns and what the combined tree must pass.

## Trust ladder
How much a run may decide on its own. A level opens only when its Entry line holds, read from the plan or git; the ladder adds no gate of its own (the gates stay with the `check` stage). The coordinator records the level it runs at as a `decision` line in `## Log`; no agent raises its own level, and a worker never asks for a higher one in its report.

Degrade: a failed gate (a `REQUEST_CHANGES` or `BLOCKED` line), a `stop_if` or `escalate_when` match, or the level's own trigger below drops the run one level for the rest of the phase. Log it as `decision` reading `degrade: L<n> → L<n-1>: <trigger>`; never retry at the same level. Only the next phase reads the entry conditions again.

### L1 one agent
- Entry: a task with a named check command (a phase task's `check:`, or a bounded scope's one command).
- Leaves behind: a `done` naming that check, its result and the tested source.
- Degrade: the same check fails twice without new evidence → there is no level below; log `blocked` and stop for the owner.

### L2 one to three agents
- Entry: tasks the plan marks independent whose write sets are disjoint (§ Separate before spawning).
- Leaves behind: a `done` per worker naming its model, branch and commit SHA, and the combined tree that passed the phase check (§ Integrate step 5).
- Degrade: a unit that exhausts its retries → L1.

### L3 continuous cleanup
- Entry: an L2 wave whose combined tree passed the phase check, and a rerunnable script that does or checks the cleanup.
- Leaves behind: each cleanup change committed with that script's output, and a gate line for the phase that is approvable on its current proof set.
- Degrade: a cleanup change that fails the script → L2.

### L4 parallel or unattended
- Entry: an approvable gate line on an earlier phase run at L2 or L3, and a stop predicate: every task carries `stop_if` and the phase carries `escalate_when`.
- Leaves behind: an independent gate on each phase it ran, and a risk verdict per PR (`check-risk.md`).
- Degrade: a needs-review risk verdict, a fail-closed one included → L3 (`check-risk.md` § Degrade).

### Example: one degrade
A phase runs at L4 with three writers. Writer two opens a PR whose `zstack-cli check risk` facts include an `always_review` hit, so its risk verdict is **needs-review**.

1. That verdict is a failed gate for L4 (its degrade line above). The coordinator appends one `decision` to `## Log`: `degrade: L4 → L3: needs-review risk verdict`.
2. The rest of the phase runs at L3. Land stops auto-merging: the flagged PR waits for the owner's review (an autonomous run to a merge: `check-risk.md` § Degrade), and the PRs that follow wait for it too.
3. The coordinator does not retry the verdict at L4 and no worker asks to go back up.
4. The next phase reads its entry conditions again. If it needs L4, it needs a fresh approvable gate line and a stop predicate; the earlier `degrade` line does not carry over.

## Width
A wave runs at most five concurrent writers, one worktree each; read-only workers do not count. The coordinator is the only committer to the integration target; each writer commits only on its own worktree branch. More independent tasks than five wait for a slot rather than widening the wave. The cap bounds every wave; L2's one to three agents sit inside it, and only a run at L4 uses the rest.

## Separate before spawning
Instructions are not concurrency control; a fence in the brief's prose is not a lock.

1. List each task's write set from its `owner:` scope, then grep the files each task will edit (docs that cite moved paths, CI workflows, `AGENTS.md`, contracts, ignore lists). On Claude Code in Code Mode (`REPL` and `Poll` tools), grep every task's write set in one script and return only the files that appear in more than one set.
2. **Separate before serializing shared state:** any file in two write sets → give it one owner, or hold it for the main agent after the merge. Never let two workers edit one file.
3. A task that moves or rewrites shared tooling (git hooks, scripts a hook or CI calls, installers) lands first; reinstall the hook before spawning the rest, or every other worktree's commit breaks.
4. Each writer gets its own worktree or branch; read-only workers get their own scratch output path outside the repo.

## Models per role
Pass `model` explicitly on every dispatch and name it in the brief; never rely on the parent default. Run `zstack-cli runtime detect --json` once per session: `host.ops` says how this host spawns, sends to, inspects, stops and picks up an agent, how it backgrounds and isolates one, whether it enforces read-only, how it ticks and how it waits on a PR, and `terminal` names the multiplexer around it, if any. Where this reference says spawn, background, worktree or read-only, do it the way those ops say; an op that starts with `unsupported` names the fallback. A `null` host means no profile matched: follow this reference as written, or ask the owner which host this is (`ZHRN_HOST=<name> zstack-cli runtime detect --json` forces a profile when markers nest; set it per command, never export it, because every worker inherits an exported value). On Claude Code with the harness agents installed (`bash scripts/install-agents.sh`), dispatch the role's agent instead of `general-purpose` so the role and model show in the agent list: `scout` (`haiku`, read-only: file search, log reading, summaries; never code edits or judgment calls), `worker` (`sonnet`), `engineer` (`opus`), `verifier` (`opus` at `high`, read-only, with the session's `fable` advisor, set by `/advisor fable` and inherited by subagents); use `scout` instead of the built-in `Explore`, whose model is not pinned; the Claude Code setup adds `test-runner` (`haiku`, read-only: runs a suite and returns only failures). `models.json` is the policy for these; `scripts/ci/test-agent-models.sh` fails when an agent's `model:` or `effort:` disagrees with it.

| Role | Agent and model |
|---|---|
| Search, log reading, summaries (no edits) | `scout` (fast tier, `haiku`) |
| Bounded edits with a stated check: moves, renames, link fixes, docs, a clear spec with a test | `worker` (worker tier, `sonnet`) |
| Ordinary implementation that needs judgment; migrations, perf, multi-layer changes even with a clear spec | `engineer` (default tier, `opus`) |
| Cross-cutting design, concurrency, subtle algorithms, no precedent in the codebase | `engineer` dispatched with `model: fable` (strongest tier) at `medium` |
| Verifier, judge, cross-review | `verifier`; a fresh-context judge, model from `models.json` `judges` |

A spec you cannot turn into ACCEPTANCE lines is not settled: settle it with the owner (`grill`) before spawning. Higher effort on an open spec only makes more assumptions for the owner, and the clearer the spec, the cheaper the agent that can do it.

The owner's named model wins over this table. Evidence of the model that ran is the dispatch parameter and the sub-agent transcript's assistant `model` field; harness entries such as an advisor attachment are not the worker's model.
## The brief
Pointers, not copies. A field you cannot fill is a task not yet scoped; do not spawn it.

```
GOAL       one sentence a stranger with no chat access can execute
SCOPE      paths it may write; paths it may not; its worktree or branch
CONTEXT    plan path + phase/task id, the absolute path of this skill's `references/operator-rules.md` for a writer (the writer loads its own phase block with one section-sliced call, the Lead pastes no plan text, a verifier reads the plan as before), files to read, upstream reports pasted in full
DESIGN     the current approach as a hypothesis the agent may challenge, or `open`; never the fix in disguise; mark each constraint `owner` or `design choice`: evidence can reopen a design choice, only the owner drops an `owner` one
ACCEPTANCE checkable criteria, one per line
VERIFY     the exact check command, plus known gotchas (hook path, commit-msg format)
TIMEBOX    a UTC deadline, checked with `date -u` between steps; at it, return partial findings and stop
FORBIDDEN  no merge, rebase, force-push, --no-verify, or fixes outside SCOPE
REPORT     PASS | ISSUES | BLOCKED (spec | premise | scope | environment); `PASS (DESIGN deviation)` when it met ACCEPTANCE another way; branch, commit SHA (or dirty-diff hash), the commands actually run and their output, deviations
```

PR-owner exception: a PR owner that lives for days must rebase onto a moving base, so a PR-owner agent that `teamwork` or `autonomous-run` spawns may rebase and force-push only its own PR branch, with `--force-with-lease=<branch>:<sha>` pinned to the SHA it last pushed. The spawning playbook logs a genuinely new branch as `unpublished` at first spawn, logs `published` with the exact remote head SHA when it takes over an already-open PR, carries forward the latest recorded publication state and pushed SHA on every retry or pickup whether or not the PR exists yet, and logs every first publication with its pushed head SHA. A respawned owner, or one spawned onto an already-open PR, has pushed nothing yet: for a branch the plan `## Log` records as published, it pins the logged SHA only after `git ls-remote --heads origin "refs/heads/<branch>"` returns a line whose ref is exactly `refs/heads/<branch>` and whose SHA is the logged SHA; otherwise it logs `blocked` and does not push. For a branch the Log records as unpublished, it first verifies that lookup returns no exact `refs/heads/<branch>` line, then publishes the logged SHA once with the create-only lease `git push --force-with-lease=<branch>: origin <sha>:refs/heads/<branch>` (the empty lease means the remote ref must not exist); an existing exact remote head means `blocked` and no push. After that first publication the exact-SHA lease rule applies. An already-open PR whose latest push did not come from an agent of this run is taken over only on the owner's go, so no owner force-pushes over a person still working on that branch. The PR owner's brief states this exception under FORBIDDEN; every other brief keeps FORBIDDEN as written. No worker merges, PR owners included.

A worker that verifies or measures commits gets their exact SHAs in CONTEXT; a measurement brief also names its method in VERIFY (sample count, what one sample is, order), and the REPORT records both. A worker that can prove a defect reports `ISSUES` and lists every defect it can prove, not only the first.

Size it to the task: a one-command task collapses the template to a paragraph that still names goal, scope, check and report. **Guard the context window:** shared exploration runs once into a scratch file outside the repo, and briefs point at it.
## Fan out
Spawn the whole wave in one message, in the background, each with its own worktree, the way the host profile's `spawn`, `background` and `isolation` ops do it. Every spawn's Log entry records its stuck-after runtime. Never resume a worker to check on it; judge idleness by side effects (git, Log, PR), read its branch, `git status`, or the task list, and never message it for status. A worker that will not be reused is stopped, and its stop confirmed.
## Aggregate
Note the wave's start time (`date -u +%Y-%m-%dT%H:%M:%SZ`) at dispatch. After each wave, never per PR, run the retro skill's `scripts/session-digest.py --signals --since <wave start> "$CLAUDE_CODE_SESSION_ID"`. No output with exit 0 is clean; a non-zero exit is not clean: report it. On a signal, dispatch `scout` to read § Supervisor mode of `retro.md` in the retro skill's references and follow it, passing the output, the active plan and the session id; the scout does not invoke the `retro` skill.

**Never Block on the Human:** ask the owner only for a real decision: an irreversible action, a product or preference call no experiment settles, a dead end that survived a replan, or a PR Land leaves for review. Rebases, retries, CI flakes, review triage and "keep going?" never reach the owner.

1. A report is a claim: reject it unless it names the tested source and the acceptance output, plus the SHAs and method a measurement brief named. A `BLOCKED` report is a request, not a rejected result, and costs no retry; answer its reason first: `spec` → settle it with the owner (`grill`), unless it names a missing VERIFY or ACCEPTANCE line, which is your brief gap: fill it and re-brief, or an open choice that can be undone, which is yours: choose it, log the choice in the plan `## Log`, and re-brief; `premise` → weigh the evidence, then answer the same worker (stopped or gone → a fresh one, on the same branch): re-brief it or keep the DESIGN with your reason, and tell every other worker whose brief rests on that premise; `scope` → widen SCOPE, route the file to its owner, or hold it until after the merge; `environment` → repair the tool, dependency or worktree, then re-brief; what you cannot repair is `BLOCKED_CONTEXT`. A `PASS (DESIGN deviation)` is a result, judged like any other against GOAL and ACCEPTANCE, never against the DESIGN. An intent the DESIGN carried but the GOAL left out is a brief gap, not a failed result: write it into the GOAL and re-brief; that costs no retry. Free re-briefs stop at two per unit: a third `BLOCKED` or brief gap on the same unit goes to the owner.
2. Accept only after checking that source, its diff against SCOPE, and its acceptance check yourself. Inspect a worker tree with `git -C <worktree>` or a subshell `(cd <worktree> && …)` so your shell stays in the main checkout. On Claude Code in Code Mode (`REPL` and `Poll` tools), collect each worker tree's diff against SCOPE and its acceptance exit code and output in one script, each command with `.nothrow()`; the acceptance judgment stays yours.
3. A rejected or missing result gets a retry chosen by cause, at most 2 per unit, each logged with its cause:
   - context limit → a fresh worker with a smaller scope;
   - dropped connection, turn cap, or no report and no visible cause → once: the host's `pickup` op on the same agent, told to finish and report; where it is unsupported, the same brief;
   - tool error → a different model;
   - rejected result (wrong output) → a fresh worker with consolidated scope (the original brief, later directives, the prior report and branch), one rung up the ladder:
     1. no real check behind the result (no test, build or repro output) → add one to VERIFY and keep the agent;
     2. the same agent at `effort: high`;
     3. the next model at its role's default effort (`worker` → `engineer` → `engineer` with `model: fable`). Past `high`, change the model, not the effort.

     Start each unit on its role's default effort; raise effort only after a failed check, not up front. A result that guessed at an open spec is not a rung: return to the owner instead. The same symptom after a retry stops the climb: find the mechanism behind both failures (re-read the path, re-frame the brief) before the next rung; a stronger model on the same framing only patches the symptom again.

   After the second failed retry → log `blocked` and plan around it; a gap never counts as a pass.
4. Race: apply the rule declared up front. For a design bakeoff, score each candidate against a 3–6 point rubric, ask a fresh-context judge (model from `models.json` `judges`) for its pick, choose one base, and graft the best part of each loser by hand; wild divergence means the brief was under-specified, so reframe and re-run rather than averaging.

## Integrate
The target is the main checkout the session started in, addressed by absolute path. A host notice that your shell moved into a worker worktree changes neither that target nor the wave: integrate there and continue.

An accepted result is not yet `done`: log a worker task's `done` only after its output is in the main checkout and the combined tree passes step 3.

1. Merge accepted branches one at a time; resolve conflicts against the plan, never by taking one side blindly. A worker that left its change uncommitted → bring over exactly its SCOPE paths, new files included, by absolute path.
2. Edit the held shared files once, after the merges.
3. Review the shared interfaces, then run the full phase check on the combined tree.
4. `high-risk` phases: a verifier (a fresh-context judge, model from `models.json` `judges`) reviews the combined diff before the gate.
5. Each `done` names the worker's model, branch and commit SHA, and the combined tree it passed on. Removing worker worktrees and branches is a delete: do it only with the owner's approval.
