# Playbook: handoff
A handoff preserves session continuity; it does not imply business acceptance or deployment. Persist resumable state in the active plan's `## Current State and Next Action`, close every cleanly checked phase, and at final closure compact the plan and move `.monows/plans/active/{slug}.md` to `.monows/plans/completed/{slug}.md`.
## Owned Plan State
The closing phase's `status:` line (only to `done`), `## Current State and Next Action`, and the step 6 compaction. Preserve every phase/task definition. `## Log` is the sole task execution-status source. Re-read the plan after any compaction.
## Steps
This reference is read once per session, not per transition. Step 5 closes with `zhrn plan`: run `zhrn plan next` first (add `--plan <slug>` only when several plans are active); its output is the next action.

- **Exit 0** — the verb ran and wrote its one line.
- **Exit 1** — a refusal, printed as `refused: <field>: <rule>; next: <command>` → run the `next:` command or stop and report it; never hand-edit the plan's frontmatter block.
- **Exit 2** — a usage error → fix the call.
- **Exit 3** — an internal or git error → stop and report it.
- **`zhrn` not on PATH** (or `zhrn plan --help` exits non-zero) → report the missing dependency and stop; no hand-written fallback.

1. **Repository state** — `git status --short --branch`, recent `git log`, diff stats.
2. **Plan state** — by section, never the whole file (slice as in `work-full.md` step 1): Current State and the `## Log`/`## Validation` tails. On Claude Code in Code Mode (`REPL` and `Poll` tools) or on pi in codemode (the `codemode` tool), read the plan once and return Current State and the `## Log`/`## Validation` tails in one script, filtered to them; otherwise slice by section. Stop on any status disagreement.
3. **Continuity facts** — done, in progress, blockers with unblock conditions, proof gaps; write each with a pointer, per the `technical-writing` skill's handoff shape (`references/technical-writing.md`).
4. **Incomplete handoff** — update Current State: honest status, `blockers:`, `open_items:`, one exact next action. The plan stays active.
5. Close every cleanly checked phase:
   - Require: phase `checked`, prior phases `done`, latest Validation `APPROVED`/`APPROVE_WITH_REQUESTS` for this phase's work, and no open blocker or proof gap.
   - There is no per-phase close: the approving `zhrn plan gate <phase>` line already marks the phase `done` (`zhrn plan status` confirms it). `zhrn plan close` takes no phase and closes the whole plan (step 6).
   - IF a phase remains → keep the plan at its active path; next action `work full phase {next-slug}`, the first one `zhrn plan next` lists.
6. **Complete the initiative**:
   - Before closing the final phase, require every prior phase to be `done` and the final phase's latest verdict line to carry the mode and judge the plan's lane requires (`check.md` § Lane Matrix): `high-risk` → mode `full` and `judge: independent`; `normal` → mode `gate`, `same-session` allowed, and `full` with `judge: independent` where the `poteto` skill's `autonomous-run.md` merges the PR. No other path.
   - A plan with a run contract (`zhrn plan status` prints `until`) closes only when the last goal yes is for the Goal as it is now and every acceptance command is a current proof. `until live` also needs § Runs Until Live done first; until then hand off as step 4.
   - Only after `zhrn plan status` shows every phase `done`, close the plan with one call, `zhrn plan close` (it follows the plan's lane; its exit code and output confirm it), then set `active_phase: none`, `lifecycle_status: completed`, `blockers: none`, `open_items: none`.
   - **Absorb** — append exactly one `decision` entry: `absorb: none`, or any of `absorb: adr <path>`, `absorb: guard <path>`, `absorb: memory <id>`, each naming an existing artifact. A hard-to-reverse decision or failure class with no ADR or guard → stop and write it first.
   - **Compact** — in `## Log`, drop `start` and `done` entries (and legacy `task_status=` lines); keep `blocked` and `decision` byte-identical. In `## Validation`, keep the last entry per phase byte-identical and drop the rest. Drop nothing else, and only in the commit that moves the plan to `completed/`. Never touch the block: the guard refuses a changed or removed line there, a plan under `completed/` with no `close` or `abandon` line, and any copy left in `active/`. It does not check this compaction.
   - `git mv .monows/plans/active/{slug}.md .monows/plans/completed/{slug}.md`, then `git add .monows/plans/completed/{slug}.md`: `git mv` stages the last staged bytes, not the close line and compaction, and the guard refuses that commit. An older plan with a second frontmatter under the block → set its `status: completed` first. Never copy: exactly one file may represent the initiative afterwards. Commit through the hook; it must pass. Cite the ADR or guard, never the completed plan; never delete it in this close.
7. **Verify** — statuses match (after a close, its output is this check, unless a later write followed it), blockers are specific, one exact next action ("continue work" is not one), no secrets, no second continuity markdown.
8. **Abandon** — only when the owner says to drop the plan, never because a phase is blocked or its proof fails: record that decision with `zhrn plan log`, run `zhrn plan abandon --reason '<why the owner dropped it>'` (one line, printable ASCII), set `lifecycle_status: abandoned`, then `git mv` and `git add` as in step 6, with no compaction. It is final: no verb writes to the plan afterwards. Code it already committed stays unjudged; list that code in the report.
## Runs Until Live
Only for a plan locked `--until live`, once every phase is done. `zhrn plan next` prints each step in turn.

1. **Ask once, before the merge.** Bring the base branch into the PR before the final gate, so the commit the owner approves is the one that was judged and will land. Then ask the deciding role "deploy?" and the accepting role "accept?" in one visit, both naming the PR's head SHA, and record what they said: `zhrn plan answer deploy yes|no --by <role> --sha <sha>`, `zhrn plan answer accept yes|no --by <role> --sha <sha>`. A `no` → the plan stays open; route to `work` with the reason. Commit the answers with nothing but the plan file.
   The role in `--by` is declared, not proven: an agent can type that line under the owner's role, and only the diff shows it. `zhrn plan next` prints the command with `<yes|no>` open. Never write an answer nobody gave; `--by agent` is refused.
2. **Before the merge and before the deploy** — `zhrn plan may-deploy --sha <commit to deploy> [--onto <base ref>] [--version-cmd '<prints the running commit>'] [--start]`. `--onto` refuses a commit that lacks the base ref's work. Before the deploy add `--start`: it records that the deploy begins, and the deploy yes is used up, whether the deploy works or not.
   - Exit 0 → it may be deployed: both answers are yes for the current Goal, and nothing but this plan's file differs from the approved commits.
   - Exit 1 → do not deploy. Another file changed, the Goal did, or that yes was used for a deploy already → ask again, on the commit to deploy. A phase is not judged → `check` first.
   - Exit 4 → that commit is already running; go to step 4.
   Keep the approved commit in the repository until the plan is closed: merge with a merge commit, or after a squash or rebase merge keep the PR's branch. The close PR is refused in a clone that lacks that commit.
3. **Deploy** — on the owner's explicit request; the deploy yes of step 1 is one, for the commit it names. `zhrn` runs no deploy and no rollback, and it cannot stop one that skips step 2.
4. **Check the live version** — `zhrn plan answer live --sha <deployed commit> --version-cmd '<cmd>' -- '<check>'`. It refuses unless the version command prints exactly that full SHA, runs the check, reads the version again, and writes yes or no from the exit code; nobody types this answer. No (exit 1, and the `no` is written) → roll back; the plan stays open, and the next deploy and the next check need a new deploy yes.
5. **Close** — steps 5–7, on a small follow-up branch whose commits hold only the plan. `zhrn plan close` compares the commit on the live line with the approved ones, not HEAD, so other merges in between do not matter.
