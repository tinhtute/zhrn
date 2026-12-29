# Playbook: autonomous-run
Drives a job, or a queue of PRs, from a confirmed goal to a checkable exit condition without waiting for the owner on the way. "autopilot" starts it too. One stop needs a person: the yes before a deploy. A multi-day program of many units runs [teamwork.md](teamwork.md); one in-session wave runs [swarm.md](swarm.md). The brief template, retry by cause and the PR-owner force-push and respawn lease rules live in the `work` skill's `work-swarm.md` reference; follow them there.

How far the run goes is the plan's `until`, never more: `verified` or `pr` stops there, `merged` lets the coordinator merge on the four checks of [§ Merge](#merge), `live` adds the one stop, the deploy and the live check. The request does not say → ask when the goal is confirmed, not later. The request is the go for each PR owner to push its own branch and open its PR.

Rules for the whole run:

- **The exit condition is a command.** It is the Goal's acceptance commands. See each one fail before the first change; one that already passes is finished or measures the wrong thing, so say so and stop. Never relax it, and a plateau is no stop ([hillclimb.md](hillclimb.md) steps 7 and 8).
- **One change per iteration:** make it, run the check, then keep it as a commit or revert it whole.
- **Do not park work that can be undone.** Take the sensible option, log it as a `decision`, go on. Ask only what § Never Block on the Human in `work-swarm.md` leaves to the owner.
- **Stay in scope.** Fix a problem outside the Goal only when it blocks the Goal, the fix can be undone, and the fix sits in its own PR; log it as a `decision` that names the three. That PR gets its own plan and its own step 4, whose proof set needs neither the app verify nor a formal check, unless its lane or `.monows/proof-policy.json` asks for one. The job's PR can build on it, but asks for no deploy yes and does not merge before it; no command checks this. On a run `until: merged` or `live` the fix's plan goes `until: merged`, and the coordinator merges the fix PR through step 6 with no word from the owner, on two checks: an independent full verdict and green CI at its head. Log the merge as a `decision`, bring the base in and go back to step 4, so the job's own verdict covers the fix too. On a run that stops earlier the fix's plan goes `until: pr`, and the owner gets both PRs. Otherwise the fix PR waits for the owner only when step 6 leaves it to them, or when a merge to the base deploys by itself, because that would come before the deploy yes: write its merge as `exact_next_action`, go on with what does not need it, then leave the run there and report. Any other problem goes into the reply as a follow-up; it is not fixed here.
- **Missing access is no stop before the deploy.** Work against the stand-in `.monows/PROJECT.md` names for each outside service. None named → build the smallest one as part of the work and name it there.
- **A broken environment is not a failed check.** A tool, login, permission or worktree fault is `BLOCKED (environment)`: repair it (a repair that changes tracked files outside the Goal follows *Stay in scope*), or log `BLOCKED_CONTEXT` with the exact command the owner has to run, and go on with what does not need it.
- **Wake on an event:** a report, a PR change (the host profile's `pr_wait` op) or a passed stuck-after time. Its `tick` op is the slow fallback. Judge an agent by side effects (pushes, PR activity, Log entries), never by its status text.
- **State:** the plan `## Log` and live `gh` only. Every spawn, retry, first publication (branch and pushed head SHA, `published` or `unpublished`), reported head, verdict, `done` and `blocked` is an entry.
- **Stop:** on the owner's stop, every agent gets a zero-writes order, reports where it stands, and keeps its brief; log `decision: hold`. Nothing resumes until the owner releases the hold.

## Steps
1. `brainstorm` — lock the contract, in this order: a draft (`zstack-cli plan new <slug> --lane <lane>`), `lock`, then the phases; a plan whose phases came first can never get one. It holds `until`, who decides, who accepts, the assumptions. A clear request → `--by agent`. Two readings with different results → every question in one round now, because no question about the goal is asked after this. Name the stand-ins, and for `live` the deploy command, the rollback command that brings back the version running now, the command that prints the running commit (`none` when nothing runs yet, never an error), and the live check, which drives the deployed version, not the checkout. For `merged` and `live`, find out whether a merge to the base deploys by itself, and write the answer under the assumptions; not known → treat it as yes. Yes → a merge is a deploy, so the run goes `until: live`, or `until: pr` and the owner merges. A queue also lists each PR's goal, the PRs the owner keeps and which PR builds on which.
2. `work full` — iterate until the exit condition holds. A failed check → [§ Retry](#retry), then fix and rerun.
3. `git` — open the PR, get CI green, answer review threads ([babysit.md](babysit.md) order and triage). Bring the base into the branch before the next step, so the commit that is judged is the one that lands.
4. `check full` — a `verifier` that wrote none of it judges the head: it reruns the gates, exercises the change on the real surface and reads the diff, not the report. The proof set holds the app verify (class `integration`: the project's `verify-<app>` skill driving the real app) and the formal checks of the code it touches (`property`, `model` or `proof`). `REQUEST_CHANGES` → step 2. For `merged` and `live` the verdict is `--mode full --judge independent` on every lane, `normal` too. No verifier can be started → stop here and report; never record your own review as one, because the guard refuses the line and a pushed line cannot be taken back. Commit the verdict, push it, then `handoff` ends a run `until: verified` or `pr`.
5. `live` only: **the one stop.** With the verdict pushed and no fix PR still open, ask for deploy and accept in one visit, per `handoff.md` § Runs Until Live step 1: the PR's head SHA (the judged commit plus this plan's own commits; say both), what the deploy changes, the rollback command. That yes covers the merge too. Record what was said, commit the plan file alone, push. `zstack-cli plan next` prints the command that records an answer, with `<yes|no>` open: it is for after they gave one, not a step to run. The owner is not there → write the question as the plan's `exact_next_action`, leave the run at this step and report.
6. `git` — merge, one PR at a time, bottom of a stack first, and only the job's own PR, PRs the owner named and a fix PR under *Stay in scope*. This replaces the `owner-reviewed` label of Land, not its other conditions. Any refusal → fix what it names, or leave the PR to the owner; never merge around it.
   - Fetch the base. This PR's plan goes `until: live` → `zstack-cli plan may-deploy --sha <head> --onto origin/<base>` has to pass. Otherwise bring the base in when its changes can affect the patch: a conflict, a file both sides changed, a change to which checks run. A base brought in goes back to step 4.
   - No unresolved review thread. `zstack-cli check risk origin/<base> <head>`: a `tests` hit, or no answer, leaves the PR to the owner. CI does not run `zstack-cli plan guard --range` here → run it on `origin/<base>..<head>` yourself.
   - [§ Merge](#merge) prints the head SHA. Run [shipping.md § Merge command](shipping.md#merge-command) with that SHA and no `--delete-branch`: the approved commit has to stay until the plan is closed.
7. `live` only: [§ Deploy](#deploy) with the merged commit. Exit 0 → `handoff` closes the plan. Exit 1 → the version from before still runs: report what failed. It printed `rolled back` → ask for a new yes before the next deploy, because one yes covers one deploy, whether it worked or not; else nothing was deployed, so fix what it names and run it again on the same yes, unless `zstack-cli` refuses that. Exit 3 → tell the owner at once, with what it printed. Either way, when the plan file has a new `a: deploying` or `a: live` line, commit the plan alone on the follow-up branch of `handoff` and push it before anything else: until then only this checkout knows that the yes was used.

## Queue of PRs
A queue needs a mode, declared before spawning. The grant covers only the PRs the owner named; any other PR, or one the owner keeps, stops at verified (in `full`, a fix PR under *Stay in scope* merges), and a request to state the plan is not a go.

- `stack` (default, `until: pr`): stop when each PR is verified and green at its current head, then hand the queue to the owner; after the handoff no agent pushes without the owner's go. Nothing merges.
- `full`, only on the owner's explicit request (`until: merged` or `live`): the coordinator merges each PR through step 6. Each PR then has its own plan, because a merge needs every phase of its plan approved.

- **One PR owner per PR:** an `engineer` or `worker` in its own worktree is the only writer of its branch. The agent that wrote a PR never approves or merges it.
- **Labels are the owner's:** no agent applies `owner-reviewed` or `allow-test-weakening`. A PR that weakens a test goes to the owner (step 6). A change that loosens a gate (a raised budget, an allowlist entry) needs a verifier's proof and the coordinator's countersign in the Log; a disabled or soft-failed check comes out.
- **A verdict covers one patch at one head SHA.** After a rebase it holds for a later check only when `git patch-id` is the same at the verdict SHA and the new head and the base brought no change to a file the patch touches or calls into. [§ Merge](#merge) is stricter: after a rebase it wants a verdict on the new head. Green CI covers only its own head and never stands in for a verdict.
- **Off the base, not stacked:** each PR branches from the base and lands on its own. Stack only when a PR builds on another ([shipping.md § Stacked or not](shipping.md#stacked-or-not)): it rebases onto its parent's branch, the stack root onto the base.
- **Verify once in full** at the code-ready head. A later head with a new patch-id gets a single verifier that reruns the gates there and reads the diff since the verdict SHA; new behavior, a redesign or a large new diff gets a full one again. Block only on what you can show: a failing run at the head, a failed gate, a bug a user would hit, or a doc line the PR made wrong.
- **Each tick** re-reads this file and the mode, runs `zstack-cli pr state <pr>...` over the queue (missing or failing → report the missing dependency and stop the tick) and reads the Log. An agent that errors, cannot start turns, or shows nothing new past its expected runtime is replaced at once from its logged branch and SHA; that counts as a retry by cause per `work-swarm.md`. One waiting on the owner is not stuck.
- **Rebase rarely:** fixes stay on the current base unless it conflicts, breaks CI or changes the same files, because each rebase restarts CI. A third rebase of a PR since its step 6 began → park that PR and report to the owner.
- **Agents end with the session:** `session-pickup` respawns PR owners from the Log.

## Commands
Run each block as it stands, from the repository root, with its names set. `scripts/ci/test-autonomous-run.sh` in the zstack repository runs these same blocks against a fake deploy.

### Retry
Before every rerun of a failed check. `unit` is `<phase>` or `<phase>/<task>`, `cause` is why it failed. Any exit but 0 → stop that unit and report; do not run the check again.

```bash
plan_file=.monows/plans/active/$slug.md
[ -r "$plan_file" ] || exit 1
tries=$(grep -cF " — $unit — decision — retry: " "$plan_file")
if [ "$tries" -ge 2 ]; then
  zstack-cli plan log "$unit" blocked "failure_class: REPEATED_LOOP, still failing after 2 retries: $cause" --plan "$slug"
  zstack-cli plan block "${unit%%/*}" --plan "$slug"
  exit 1
fi
zstack-cli plan log "$unit" decision "retry: $cause" --plan "$slug"
```

### Merge
Prints the head SHA when an independent full verdict, green CI, the app verify and the formal checks all stand at the PR's head and the plan's `until` covers a merge. A missing one counts as failed. For a fix PR under *Stay in scope* set `fix=1`: it needs the verdict and green CI, and a plan `until: merged`. For every other PR leave `fix` empty.

```bash
zstack-cli pr may-merge "$pr" --plan "$slug" ${fix:+--fix}
```

### Deploy
`sha` is the merged commit; `deploy`, `rollback`, `version_cmd` and `live_check` are the commands from step 1. Any failure after the deploy started rolls back. Exit 1: the version from before runs. Exit 3: nothing shows that it does, as after a failed rollback, or when `sha` was already running and the older version is not known.

```bash
back() {
  sh -c "$rollback" && now=$(sh -c "$version_cmd") && [ "$now" = "$before" ] && [ "$now" != "$sha" ] && echo "rolled back, running: $now" && exit 1
  echo "ROLLBACK NOT CONFIRMED, running: ${now:-unknown}, before: $before" >&2
  exit 3
}
git fetch -q origin "$base" || exit 1
before=$(sh -c "$version_cmd") || exit 1
zstack-cli plan may-deploy --plan "$slug" --sha "$sha" --onto "origin/$base" --version-cmd "$version_cmd" --start
case $? in
  0) sh -c "$deploy" || back ;;
  4) ;;
  *) exit 1 ;;
esac
zstack-cli plan answer live --plan "$slug" --sha "$sha" --version-cmd "$version_cmd" -- "$live_check" || back
```

## What this does not guarantee
- The deploy yes is a line an agent could type itself. It shows in the PR; nothing else catches it. The same holds for `judge: independent`.
- `zstack-cli pr may-merge` decides, it does not enforce. GitHub blocks a merge only where a required check does; elsewhere the run relies on the coordinator asking.
- `--fix` is declared too: nothing checks that the PR is a fix and not the job itself. `zstack-cli` refuses it only on a plan `until: live`. Nothing checks either whether a merge to the base deploys by itself; the run relies on the answer from step 1.
- App verify and formal checks are read from the classes of the judged proof set. The guard reruns the proofs of a set in the hook and in CI, and a touched domain's checks in CI; `may-merge` reruns nothing.
- `zstack-cli` counts only a deploy that asked `may-deploy --start`, as [§ Deploy](#deploy) does. One run any other way leaves no record, and neither does a merge that deploys by itself: that deploy has used the yes, so ask for a new one before the next.
- An unattended run cannot log in, grant a permission or do the customer's side. It reports those with the exact command.

Reply: how far the run got against `until`; the exit condition and its last result; each PR with its link, live `gh` state and verdict SHA; what was merged and deployed, and the live check; retries, decisions, stand-ins used and follow-ups; and the one thing waiting on the owner, with its command.
