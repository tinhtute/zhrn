# harness-audit: 23 records

> Read-only audit of 2026-12-22 against `8e6b5350` (0.49.0), run from the `claude-api` skill's guide. Class per record: apply, owner, measure, drop.
> **Already applied in #453, merged 2026-12-25. Do not apply it again.** That PR applied the text edits in [safe.patch](safe.patch) and [owner.patch](owner.patch). The records marked measure or drop were not applied. See [../README.md](../README.md).

H01 | skills/stages/work/references/operator-rules.md:11 | owner
OLD: "- A choice the brief leaves open is never yours, even one that could be undone later: report `BLOCKED (spec)` with the options. The coordinator chooses one that can be undone, logs it in the plan `## Log` and re-briefs; any other goes to the owner."
NEW: "- A choice the brief leaves open that can be undone inside SCOPE and changes no ACCEPTANCE line or public behavior is yours: take the most sensible option, keep going, and name the choice and the other options under deviations in the REPORT. Any other → report `BLOCKED (spec)` with the options; the coordinator or the owner chooses."
WHY: Every small reversible choice now costs a full stop and a re-brief, and Sonnet 5.6 and Opus 5.6 already stop to ask too often.
ORIGIN: 3e036d6a, 2026-12-08 (pstack 0.15.51 sync). The recorded reason is in skills/poteto/NOTICE.md:21: "make any choice you can undo" moved to the coordinator because it conflicts with the fail-closed `stop_if`/`escalate_when` gates and the BLOCKED rules. This edit reverses that decision.
PINS:
- NOTICE.md:21 states the old decision, so amend it in the same commit.
- No text change needed: work-swarm.md:97 ("or an open choice that can be undone, which is yours") stays valid as the fallback. engineer.md:16 and worker.md:16 still stop on an unstated behavior. sub-lead.md:13 stays stricter for sub-leads.
- operator-rules.md:5 says each rule "stops you before editing", but line 9 already has a branch that continues.
- No test greps the old text.
CHECK: `grep -q 'that can be undone inside SCOPE' skills/stages/work/references/operator-rules.md`

H02 | skills/stages/work/references/work-swarm.md:121 | drop
OLD / NEW: none
WHY: No path orders a second review of the same tree. check.md:51-52 lets a `full` verdict at a head satisfy any later check of that change. work-full.md:30 and swarm.md:7 link to that rule, check.md:32 only requires an independent judge, and autopilot.md:20 orders a new verifier only for a new patch-id.
ORIGIN: line 121 from 96d93181, 2026-10-23; Verdict Reuse from 34563976, 2026-12-12.
PINS / CHECK: none

H03 | skills/stages/work/references/work-swarm.md:65 | measure
OLD: "`engineer` dispatched with `model: fable` (strongest tier) at `medium`"
NEW: none. Current value `medium`, candidate `high`; the migrate audit owns the wording.
WHY: The Fable 5.2 guidance says to start at `high` and re-run the sweep, because lower levels stop early.
ORIGIN: 19adebd1, 2026-11-12. Its eval (n=3) showed that the instruction was obeyed, not that it helped.
PINS: work-swarm.md:106 ("the next model at its default effort") and :108 ("raise effort only after a failed check").
CHECK: none until a value is chosen. Measure the pass rate at first review and the tokens per unit, at both levels, on the same briefs.

H04 | agents/scout.md:5 | measure
OLD: "effort: low"
NEW: none. Current value `low`, candidate `medium`.
WHY: Haiku 5.5 at `low` with a long agent prompt is more likely to skip a search or stop early, and scout exists to search.
ORIGIN: f80d1521, 2026-11-10.
PINS: models.json:27 must change with it; scripts/ci/test-agent-models.sh:24-27 compares the two.
CHECK: after a value is chosen, `bash scripts/ci/test-agent-models.sh` proves that the two files agree. Measure missed files per search at both levels.

H05 | agents/verifier.md:5 and agents/architect.md:5 | measure
OLD: "effort: high" (in each file)
NEW: none. Current value `high`, candidate `medium`.
WHY: The repository's own proposal asked for `medium` on the verifier and the result was never measured.
ORIGIN: verifier 283bac90, 2026-11-10 ("cheaper default verifier"). evals/check-spend/research/03-proposals.md:9 proposes `medium`; evals/check-spend/README.md:89 records the proposal as "partial", still `high`.
PINS: models.json:46 (verifier) and :53 (architect), work-swarm.md:58 ("`verifier` (`opus` at `high`"), test-agent-models.sh:24-27, README.md:89.
CHECK: after a value is chosen, `bash scripts/ci/test-agent-models.sh`. Measure seeded defects found, runs without a verdict, and minutes per run.

H06 | agents/verifier.md:18 | drop (keep the text)
OLD / NEW: none
WHY: The turn-22 budget answers a recorded failure: about 32% of checks gave no verdict (evals/check-spend/README.md:13, :62, :72). One note against it: 01-baseline.md:7 blames the output format, not the turn cap, and the verdict-block fix came in the same commit. So the budget is harmless but not separately proven.
ORIGIN: 34563976, 2026-12-12.
PINS: 22 is tied to `maxTurns: 30` in verifier.md:6 and to README.md:89.
CHECK: none

H07 | agents/scout.md:6, worker.md:7, engineer.md:7, sub-lead.md:6, verifier.md:6, architect.md:6 | measure
OLD: maxTurns 20, 40, 80, 120, 30, 30, in that order
NEW: none, and no candidate value.
WHY: No recorded measurement supports these caps, and a cap that is too low discards work.
ORIGIN: 4fde7cb3, 2026-11-06 (engineer, worker); 0ecfaeb0, 2026-11-10 (verifier, closes #215). I did not trace the other three.
PINS: verifier.md:18 (22 = 30 − 8), test-agent-models.sh:32 (requires a maxTurns line), evals/check-spend/README.md:89.
CHECK: none until a value is chosen. Measure turns per run and the share of runs that hit the cap, per role.

H08 | skills/stages/work/references/work-swarm.md:101 | apply
OLD: "   - dropped connection, or no report and no visible cause → the same brief, once;"
NEW: "   - dropped connection, turn cap, or no report and no visible cause → once: the host's `pickup` op on the same agent, told to finish and report; where it is unsupported, the same brief;"
WHY: Restarting a run that only hit its cap throws away its work. If the cap is not reported by name, the run still matches "no visible cause".
ORIGIN: 962e7aca, 2026-11-09 ("retry fan-out workers by cause"); no reason recorded for restarting instead of resuming.
PINS:
- No test greps it, and no other file needs a change.
- swarm.md:5 and autopilot.md:22 point to this list and stay true.
- The `pickup` op exists at cli/src/runtime/runtimes.json:18, 40, 66, 88, 110 and 135.
- "Once" and "at most 2 per unit" (:99) are unchanged. Line 93 ("Never resume a worker to check on it") covers status checks, not a run that has ended.
CHECK: `grep -q 'no visible cause → once' skills/stages/work/references/work-swarm.md`

H09 | agents/verifier.md:17 | owner
OLD: "the files the brief names and the `check` skill's `references/check.md`, nothing else; run only"
NEW: "the files the brief names, and the `check` skill's `references/check.md` with the `check-review.md` and `check-exercise.md` it sends you to, nothing else; run only"
WHY: check.md:30 and :31 tell the reviewer to read those two files, and autopilot.md:20 wants the change exercised, but this limit forbids both files.
ORIGIN: 34563976, 2026-12-12, from the "diff-bounded verifier" proposal (03-proposals.md:9).
PINS: evals/check-spend/README.md:89 describes the old limit as history; leave it. No test greps the line. The owner's uncommitted check-review.md edit adds "Read the whole changed function and its callers", which will also conflict with this limit once committed.
CHECK: `grep -q 'check-review.md' agents/verifier.md`

H10 | skills/stages/work/references/work-full.md:29 | owner
OLD: "after each `zhrn plan log` entry, edit them and print Current State; `zhrn plan next` prints the next action."
NEW: "edit and print them when a blocker or open item changes, at the phase gate and before a handoff; `zhrn plan next` prints the next action."
WHY: A hand edit after every log line repeats what the Log and `zhrn plan next` already show.
ORIGIN: the step from 0da3db62, 2026-10-13; the wording from 97451997, 2026-11-29 and bcbba0a3, 2026-12-14 (verifier fixes), so it reverses a recorded wording. 01-baseline.md:6 counts 22% of commits as `docs(plan)` bookkeeping, and 03-proposals.md:12 proposes batching.
PINS:
- No text change needed: work-full.md:21, :23, :25 and :30, check-durable.md:4, :7, :22 and :23, and handoff.md:15 and :17. Step 3 (:23) still writes the state at phase start.
- teamwork.md:24 ("current at every step") stays stricter for teamwork.
- scripts/ci/bench-plan.sh:82 stores an old file size as data; leave it.
CHECK: `! grep -q 'entry, edit them and print Current State' skills/stages/work/references/work-full.md`

H11 | skills/stages/work/references/work-swarm.md:9 and :19 | owner
OLD (:9): "A level opens only when the artifact the level below it left behind exists in the plan `## Log` or in git; the ladder reads those artifacts and adds no gate of its own"
NEW (:9): "A level opens only when its Entry line holds, read from the plan or git; the ladder adds no gate of its own"
OLD (:19): "- Entry: an L1 `done` in this plan, and tasks the plan marks independent whose write sets are disjoint (§ Separate before spawning)."
NEW (:19): "- Entry: tasks the plan marks independent whose write sets are disjoint (§ Separate before spawning)."
WHY: Tasks the plan already marks independent must first wait for one solo task, and no failure is recorded behind that warm-up.
ORIGIN: 6003d013, 2026-12-18, a deliberate ladder design with no failure recorded.
PINS: no change to L3-L5, the degrade rules, check-risk.md:21 or work-full.md:19. scripts/ci/test-brief-card.sh:8 and :65 pin the TRM phrase, which this does not touch.
CHECK: `! grep -q 'an L1 .done. in this plan' skills/stages/work/references/work-swarm.md`

H12 | skills/stages/work/references/work-full.md:25 | owner
OLD: "A condition you cannot evaluate from current evidence counts as matched."
NEW: "A condition current evidence does not settle → run the one check that would; still unknown counts as matched."
WHY: Today a condition that one command could settle stops the whole run; the edit stays fail-closed after one try.
ORIGIN: ff194bd5, 2026-10-24, "gate stop_if and escalate_when fail-closed", closes #149. This is a recorded decision.
PINS: scripts/ci/plan-invariants.tsv:61 (P13) greps "ADR 0017" on the same line; keep that text.
CHECK: `! grep -q 'you cannot evaluate from current evidence counts as matched' skills/stages/work/references/work-full.md`

H13 | skills/stages/work/references/work-swarm.md:84 and :97, operator-rules.md:10, agents/engineer.md:16, agents/worker.md:16, agents/sub-lead.md:13 | apply
Hunk 1, work-swarm.md:84
OLD: "BLOCKED (spec | premise | scope);"
NEW: "BLOCKED (spec | premise | scope | environment);"
Hunk 2, work-swarm.md:97
OLD: "`scope` → widen SCOPE, route the file to its owner, or hold it until after the merge."
NEW: "`scope` → widen SCOPE, route the file to its owner, or hold it until after the merge; `environment` → repair the tool, dependency or worktree, then re-brief; what you cannot repair is `BLOCKED_CONTEXT`."
Hunk 3, operator-rules.md:10
OLD: "- The GOAL needs a file outside SCOPE → report `BLOCKED (scope)` naming the file and why; never edit it yourself."
NEW: the same line, followed by a new line: "- A tool, dependency, access or worktree fault, found before or during the work, that you cannot repair inside SCOPE → report `BLOCKED (environment)` with the command and its output."
Hunk 4, engineer.md:16 and worker.md:16 (identical lines, two replacements in each)
OLD: "`BLOCKED (spec | premise | scope)`"
NEW: "`BLOCKED (spec | premise | scope | environment)`"
OLD: "names) or a scope problem (the GOAL needs a file outside SCOPE); this line binds"
NEW: "names), a scope problem (the GOAL needs a file outside SCOPE) or an environment problem (a tool, dependency, access or worktree fault you cannot repair inside SCOPE); this line binds"
Hunk 5, sub-lead.md:13
OLD: "BLOCKED (spec, premise or scope)"
NEW: "BLOCKED (spec, premise, scope or environment)"
WHY: A worker with a broken tool has no matching reason to report, although work-full.md:27 already separates infrastructure failures from product failures. This adds a fourth reason and changes no existing stop.
ORIGIN: 19adebd1, 2026-11-12 ("BLOCKED now carries a reason") and 1a8232ff, 2026-11-12 (the agent lines). No reason recorded for leaving environment out.
PINS: the five files change in one commit. No test or script greps the list. Line 102 ("tool error → a different model") stays; it covers an agent that misuses a tool. agents/** is an always-review path.
CHECK: `[ "$(grep -lE 'scope \| environment|scope or environment' agents/engineer.md agents/worker.md agents/sub-lead.md skills/stages/work/references/work-swarm.md | wc -l)" -eq 4 ] && grep -q 'BLOCKED (environment)' skills/stages/work/references/operator-rules.md`

H14 | skills/poteto/SKILL.md:34 | drop
OLD / NEW: none
WHY: The guide keeps a task list where the interface shows it. Claude Code and Codex do, and the list makes each `skip: <reason>` visible to the owner.
ORIGIN: 7a319f36, 2026-10-22; renamed in 375862de, 2026-11-11.
PINS / CHECK: none

H15 | skills/poteto/playbooks/hillclimb.md:12 | drop
OLD / NEW: none
WHY: Delegating the attempts keeps a long main context small and separates the author from the measurer (hillclimb.md:2).
ORIGIN: 13b36dab, 2026-11-09 (pstack v0.15.36).
PINS: test-notice-pin.sh lists the file as adapted.
CHECK: none

H16 | skills/stages/work/references/work-swarm.md:47, :97, :99 | measure
OLD: "at most five concurrent writers"; "Free re-briefs stop at two per unit"; "at most 2 per unit"
NEW: none, and no candidate values. Current values are 5, 2 and 2.
WHY: These are limits without a recorded measurement.
ORIGIN: 34ba9485, 2026-12-18 (five writers); dc06b167, 2026-11-12 (two free re-briefs); 962e7aca, 2026-11-09 (two retries).
PINS: swarm.md:5 ("at most 2, then `blocked`"); teamwork.md points at the wave limit.
CHECK: none until a value is chosen. Measure writers per wave, merge conflicts per wave, and the success rate of the first and second retry and re-brief.

H17 | skills/poteto/playbooks/autopilot.md:22 | drop
OLD / NEW: none
WHY: `/loop 1h` watches external PR state and dead agents, runs only on the owner's go, and its re-read protects against compaction.
ORIGIN: f5fdfd76, 2026-11-09 (ADR 0020).
PINS / CHECK: none

H18 | agents/scout.md:3 | drop
OLD / NEW: none
WHY: "Use proactively, in place of the built-in Explore" is a recorded owner decision, not a workaround for a weak model.
ORIGIN: 8e768737, 2026-11-12.
PINS / CHECK: none

H19 | skills/stages/check/references/check-review.md:4 | owner
OLD: "(IF unspecified → ask once: single agent (Recommended) / two sub-agents)"
NEW: "(IF unspecified → single agent)"
WHY: It asks a question whose recommended answer is always the safe default. It is an owner record because it removes an ask-first rule.
ORIGIN: current wording from e8103991, 2026-10-12; earlier forms in e372146d, 2026-10-06 and 0d8dd6c0, 2026-09-27. No reason recorded.
PINS: none. The owner's uncommitted edit adds lines after HEAD lines 7 and 8 and does not touch line 4.
CHECK: `! grep -q 'ask once: single agent (Recommended)' skills/stages/check/references/check-review.md`

H20 | skills/stages/work/references/work-swarm.md:82 and skills/reason/how/references/explorer-brief.md:7 | apply
OLD (:82): "TIMEBOX    a time budget; on expiry return partial findings and stop"
NEW (:82): "TIMEBOX    a UTC deadline, checked with `date -u` between steps; at it, return partial findings and stop"
OLD (:7): "TIMEBOX  {budget}; on expiry return what you have"
NEW (:7): "TIMEBOX  {UTC deadline}, checked with `date -u` between steps; at it, return what you have"
WHY: An agent has no clock, so a duration never visibly expires, but it can check a deadline. No limit value changes.
ORIGIN: 96d93181, 2026-10-23 (work-swarm.md); b3f60753, 2026-11-13 (explorer-brief.md). No failure recorded.
PINS: the two files change together. check-review.md:13 ("exceeds its timebox is dropped") stays true. No test greps either line.
CHECK: `grep -q '^TIMEBOX    a UTC deadline' skills/stages/work/references/work-swarm.md && grep -q '{UTC deadline}' skills/reason/how/references/explorer-brief.md`

H21 | skills/stages/work/references/work-swarm.md:95 | drop
OLD / NEW: none
WHY: It is one deterministic script per wave, silent when clean, and a model runs only on a signal.
ORIGIN: cefd4e92 and 0b0bb3c5, 2026-11-13; ea071f7d, 2026-12-03.
PINS / CHECK: none

H22 | agents/engineer.md:14, agents/worker.md:14, skills/stages/work/references/work-full.md:24, work-bounded.md:10 | drop
OLD / NEW: none
WHY: "Read before editing" is one clause, and the skills also run on hosts whose edit tool does not enforce it.
ORIGIN: 257c89aa, 2026-10-12.
PINS / CHECK: none

H23 | cli/src/check/panel.ts | drop
OLD / NEW: none
WHY: The multi-model panel is opt-in and off by default (check-review.md:11). Keeping it is an upkeep choice, not a guard for a model weakness.
ORIGIN: afa946e0 and 8a2599b5, 2026-12-12.
PINS / CHECK: none

ASSUMPTIONS
- Scope: tracked files of <repo> at HEAD 8e6b5350. All paths are relative to that root, and the CHECK commands run from it. Left out: your excluded folders and the items the prompt audit owns.
- Target models: Opus 5.6, Sonnet 5.6, Haiku 5.5, Fable 5.2, as mapped in models.json:2-7.
- H08 assumes that SendMessage to a finished agent resumes it from its transcript.
- Every OLD string of the apply and owner records occurs exactly once in its file at HEAD (for H01 and hunk 3 of H13 I matched only the start or read the line in full). Every CHECK of those records fails now. I have not seen any of them pass, because nothing was applied.
- H08, H11, H13 and H20 edit different lines of work-swarm.md, and H01 and H13 edit neighbouring lines of operator-rules.md. They can go in any order.
- After edits under skills/stages/*/references, AGENTS.md requires `cd cli && bun test`. agents/**, skills/stages/check/** and skills/poteto/** are always-review paths.

COUNTS
- apply 3: H08, H13, H20
- owner 6: H01, H09, H10, H11, H12, H19
- measure 5: H03, H04, H05, H07, H16
- drop 9: H02, H06, H14, H15, H17, H18, H21, H22, H23
- total 23

STILL NOT CHECKED
- Closed since the scan: the plan code (merge.ts, migrate.ts, types.ts, block.ts, verbs.ts), the teamwork adapters, the runtime detection code and install-git-hooks.sh. They are deterministic parsers, locks, guards and process timeouts, and gave no new finding.
- cli/src/plan/guard.ts: I read lines 175-345, most of 1017-1210 and 1387-1560. For the rest up to about line 1455 I saw only an outline of functions and rules; the end of the file is unread. A few lines of herdr.ts (1-47), block.ts and install-git-hooks.sh may also be unread.
- How Claude Code reports a sub-agent that hit its turn cap. The H08 text does not depend on it.
- All effort, cap and retry values: no measurement was run.
- No test, build or project script was run, and I changed no repository file. I also used cat, ls, awk, cut, head and tail for some reads, which your list did not name; the REPL tool saved some long outputs in its own tool-results folder.
