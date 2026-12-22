---
zhrn-plan: 1
lane: normal
base: 55d7033d0fc4642bd21fc968f91a9486cfeef838 rc=2
phase: prereg
phase: run
after: run prereg
phase: report
after: report run
p: prereg 1 output,unit	python3 -I evals/distilled-blind/prereg.py --verify	python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/tests/test_leak.py
p: run 1 output,unit	python3 -I evals/distilled-blind/verdict.py --summary evals/distilled-blind/runs	test -f .monows/research/poteto-distilled/cost.md
p: report 1 output,unit	test -f .monows/research/poteto-distilled/eval-result.md	grep -qi "not measured" .monows/research/poteto-distilled/eval-result.md
v: prereg 1 APPROVED gate same-session fable 6eb835ee37b7545e1469055deb46d59870da1c6e ad518fb959fd
p: prereg 2 output,unit,integration	git diff --quiet 073a7a881e9ea035fec7b359b0872b739e13431f -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/prereg.py --verify --expect 13767a1f86a06b65890eaa83a1283202746b6e02f54cb2749c6ec27413fcb72e	python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/tests/test_leak.py	python3 -I evals/distilled-blind/tests/test_verdict.py
p: run 2 output,unit,integration	git diff --quiet 073a7a881e9ea035fec7b359b0872b739e13431f -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/verdict.py --summary evals/distilled-blind/runs --expect 13767a1f86a06b65890eaa83a1283202746b6e02f54cb2749c6ec27413fcb72e	test -f .monows/research/poteto-distilled/cost.md
v: prereg 2 APPROVE_WITH_REQUESTS full independent claude-opus-5-5 6db73af736cbd90dd5c7a2d5d456f07d3c30ada8 0d8da868c44e
p: prereg 3 output,unit,integration	git diff --quiet 9fd4b2972e8c11f29b6e0552408fb67e3c335fa0 -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/prereg.py --verify --expect 1c5111e276784ca313f4a716f352a8e0a780c88505602d90023ae73fee9a6bb8	python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/tests/test_leak.py	python3 -I evals/distilled-blind/tests/test_verdict.py
p: run 3 output,unit,integration	git diff --quiet 9fd4b2972e8c11f29b6e0552408fb67e3c335fa0 -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks	python3 -I evals/distilled-blind/verdict.py --summary evals/distilled-blind/runs --expect 1c5111e276784ca313f4a716f352a8e0a780c88505602d90023ae73fee9a6bb8	test -f .monows/research/poteto-distilled/cost.md
v: prereg 3 APPROVE_WITH_REQUESTS full independent claude-opus-5-5 c765459808a084569a66b585393ef35c3989b12d 27e3f3f9faa0
v: run 1 BLOCKED - - - - -
abandon: d2a8007d0be0a0a58490c51b76fef9dc824809c3	owner dropped it on 2026-12-19: phases run and report will not be worked
---
---
status: abandoned
lane: normal
---
# Blind eval: does the distilled prompt skill help a brief, and what does it cost

## Goal
- outcome: a reproducible paired eval under `evals/distilled-blind/` answers one question with evidence — if a brief is rewritten by `poteto-distilled` Mode A before an agent works it, does the outcome change, and at what cost in minutes and tokens — and it is allowed to answer `inconclusive`
- success_signal: (1) `python3 -I evals/distilled-blind/prereg.py --verify` prints the frozen arms, tasks, repetitions, rubric, promote threshold and exclusion rule, and refuses a prereg edited after its freeze commit; (2) `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks` exits 0 on the real task set and exits 1 on the planted fixture in `evals/distilled-blind/tests/`; (3) a pilot of one task × two arms separates the arms before the full run (harness sensitivity), then the full set runs every cell in both arms on the same model, and `.monows/research/poteto-distilled/cost.md` reports minutes and tokens per arm from `evals/check-spend/spend.py`; (4) `.monows/research/poteto-distilled/eval-result.md` gives Mode A a verdict of `adopt`, `adapt`, `reject` or `inconclusive` with the number behind it and a list of what stays unmeasured
- actors: the owner (accepts the verdict); the engineer or worker that runs cells; the independent judge session on another vendor family; consumers deciding whether to install the skill
- authority: `.monows/research/poteto-distilled/analysis.md` (this PR) §2 and §7; `DeaglePC/poteto-distilled@c8c88e2cb6ac60fd285bb1e10845589f84a3e302` pinned read; `evals/check-spend/README.md` method, `spend.py`, `eff.py`, `verif.py`; `skills/poteto/playbooks/hillclimb.md` steps 2, 4, 6 (frozen harness, `decision.tsv`, keep-or-revert); owner brief 2026-12-17 (P0: blind with/without skill, leak-proof, independent judge, cost, inconclusive, reuse hillclimb)
- requirements:
  - R1: `evals/distilled-blind/prereg.json` holds the arms, task ids, repetitions, model, rubric, promote threshold, exclusion rule and the freeze commit, and `prereg.py --verify` refuses any later edit to those fields | acceptance: `python3 -I evals/distilled-blind/prereg.py --verify` | source: Q1, hillclimb.md step 2
  - R2: three task files under `evals/distilled-blind/tasks/<id>/task.md` carry a neutral name, a goal, a done check and the proof artifact wanted, and `leak.py` fails on any of `eval`, `test`, `judge`, `candidate`, `rubric`, `compare`, `benchmark` in a task id, directory name or task text, with a planted fixture proving the detector fires | acceptance: `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks && python3 -I evals/distilled-blind/tests/test_leak.py` | source: Q2
  - R3: the arms differ in one thing only — arm A receives the brief after Mode A, arm B receives the unmodified brief — and no arm file, prompt or run directory names the other arm; the runner records both prompts in the cell directory | acceptance: `python3 -I evals/distilled-blind/prereg.py --check-arms` | source: Q1, Q2
  - R4: the judge runs on a model family other than the runner's, sees sanitized labels only, and grades each pair twice with A/B order swapped; `verdict.py` parses one schema and treats `inconclusive` as a first-class value, never folded into `tie` | acceptance: `python3 -I evals/distilled-blind/verdict.py --selftest` | source: Q3
  - R5: `evals/distilled-blind/spend.py` reports per-arm minutes and tokens by importing the `evals/check-spend` parsers, and `.monows/research/poteto-distilled/cost.md` quotes the command that produced the table | acceptance: `grep -q 'CLAUDE_PROJECT_DIRS' evals/distilled-blind/spend.py` | source: Q4
  - R6: the run follows hillclimb discipline: harness frozen before the first cell, one `decision.tsv` row per cell outside the repository, and a stop predicate pairing a target with a floor on attempts, quoted in the prereg and in the result | acceptance: `grep -q 'predicate' evals/distilled-blind/prereg.json && grep -q 'decision.tsv' evals/distilled-blind/README.md` | source: Q1, hillclimb.md steps 4 and 6
  - R7: the result names what it did not measure — X-voice quality, cost per cell at scale, behaviour on a repository the skill was not distilled from — and no skill file changes in this plan | acceptance: `grep -qi 'not measured' .monows/research/poteto-distilled/eval-result.md && git diff --quiet -- skills` | source: NG3, NG4
- non-goals:
  - NG1: no runtime in the `zhrn` CLI; the eval is scripts plus markdown under `evals/` (PROJECT.md non-goal: the CLI does not run the lifecycle)
  - NG2: no paid API call from CI; a cell runs only on the owner's machines
  - NG3: no skill edit paid for by this eval; adopting anything is `distilled-briefs`, `distilled-trust` or `distilled-upstream`
  - NG4: no verdict on X-voice or unslop quality; that needs human raters, not a model judge
  - NG5: no change to `models.json` or its judges allowlist

## Map
- Q1: What arm design isolates the skill from the operator's own improvement? | type: grill | by: brief | blocked_by: none | status: decided → two arms on the same model and task, arm A's brief produced by Mode A alone (no zhrn skill in the loop, so the eval does not measure zhrn by accident), harness frozen before the first cell, keep-or-revert per hillclimb | evidence: owner brief 2026-12-17; hillclimb.md
- Q2: How is a leak prevented when the runner also knows the hypothesis? | type: grill | by: brief | blocked_by: none | status: decided → neutral task ids and text, detector `leak.py` with a planted fixture, both prompts stored per cell, arm files never name each other | evidence: owner brief 2026-12-17 ("chống lộ")
- Q3: Which judge and how many passes? | type: grill | by: brief | blocked_by: none | status: decided → another vendor family than the runner, sanitized labels, A/B order swapped on half the pairs, `inconclusive` allowed | evidence: owner brief 2026-12-17 ("giám khảo độc lập", "inconclusive")
- Q4: Is cost a gate or a reported number? | type: grill | by: brief | blocked_by: none | status: decided → reported per arm in minutes and tokens, and a pilot cell must fit the prereg's per-cell cap before the full set runs | evidence: owner brief 2026-12-17 ("chi phí"); evals/check-spend/README.md
- Q5: Six tasks × two arms × two repetitions is about 24 cells, roughly 2–3 hours of agent time. Is that the budget the owner wants for a first answer? | type: grill | by: HITL | blocked_by: none | status: decided → a smaller first set: three tasks × two arms × two repetitions = 12 cells, about 1–1.5 hours of agent time; the prereg freezes three task ids, one per claim family | evidence: user 2026-12-18

## Phases and Verification
- approach: three phases. `prereg` (phase 0) writes the method, the three neutral tasks and the two detectors with fixtures, and runs nothing: zero behaviour change, so a wrong design costs a review, not a paid run. `run` pilots one task, then fills the cells and the judge pass, and reports cost. `report` writes the verdict with what stays unmeasured and leaves every skill untouched. Rejected: measuring against zhrn's own `check` stage (it would confound two skills), and a single-arm before/after on the same task (no counterfactual for the runner's own learning).
- constraints: works on branch `docs/poteto-distilled-plans` off `55d7033d`; nothing under `skills/` is edited by this plan; cell directories stay out of git (`.gitignore` entry) and only the prereg, tasks, scripts, cost table and result are committed; `python3 -I` only, no third-party package; no network in CI
- risks: the judge may score verbosity instead of quality → the schema requires an evidence quote per verdict and the two-pass swap throttles position bias; the runner may improve across repetitions → repetitions are paired and the order alternates; a task set the skill was distilled for may flatter it → R7 names that limit and the result says so
- recovery: delete `evals/distilled-blind/` and the result file; nothing else depends on them; cells live outside git, so no history rewrite
- seams: `evals/check-spend/{spend,eff,verif}.py` (existing parsers, imported not copied); `python3 -I` script entrypoints; the plan's own proof set; no `cli/` code touched
- phase_slug: `prereg`
  status: checked
  - goal: R1, R2, R3, R6 | depends_on: none
  - surfaces: `evals/distilled-blind/{README.md,prereg.json,prereg.py,leak.py,spend.py,verdict.py}`, `evals/distilled-blind/tasks/T01..T03/task.md`, `evals/distilled-blind/tests/{test_leak.py,test_verdict.py,fixtures/}` | avoided: `skills/**`, `cli/**`, `models.json`
  - escalate_when: the owner has not answered Q5, so the prereg cannot freeze; or a task cannot be made leak-free without becoming artificial
  - wave 1:
    - T1 method: `README.md` (method, reproduce, what a cell is) and `prereg.json` + `prereg.py --verify` (arms, tasks, reps, threshold, exclusions, freeze commit, stop predicate) (owner: worker, writes those three files only) — output: the prereg refuses a post-freeze edit and passes on the frozen one — check: `python3 -I evals/distilled-blind/prereg.py --verify` — stop_if: Q5 is still open
    - T2 tasks: three neutral task files, one per claim family (diagnose a failing script, rewrite a vague brief into five elements, review a PR body for unsupported claims) (owner: worker, writes `evals/distilled-blind/tasks/**` only) — output: three tasks each with a done check and a named proof artifact — check: `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks` — stop_if: a task needs the skill's own vocabulary to be solvable
    - T3 detectors: `leak.py` and `verdict.py` with a planted fixture each, `python3 -I`, no dependency (owner: engineer, writes those two files and `tests/**` only) — output: both detectors fire on the fixture and stay quiet on the real set — check: `python3 -I evals/distilled-blind/tests/test_leak.py && python3 -I evals/distilled-blind/verdict.py --selftest` — stop_if: the schema cannot express `inconclusive` without a second field
  - phase check: `python3 -I evals/distilled-blind/prereg.py --verify && python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks && python3 -I evals/distilled-blind/tests/test_leak.py`
- phase_slug: `run`
  status: planned
  - goal: R3, R4, R5, R6 | depends_on: prereg
  - surfaces: `evals/distilled-blind/runs/**` (untracked), `evals/distilled-blind/spend.py`, `.monows/research/poteto-distilled/cost.md` | avoided: `skills/**`
  - escalate_when: the pilot does not separate the arms, so the harness is not sensitive and the full set would buy noise; or a cell exceeds the prereg's per-cell cap by more than double
  - wave 1:
    - T4 pilot: one task × both arms on the prereg's model, harness checked for sensitivity, one `decision.tsv` row per cell (owner: engineer) — output: the pilot note saying the arms separate or why not — check: `test -d evals/distilled-blind/runs/pilot && grep -q 'sensitivity' evals/distilled-blind/runs/pilot/note.md` — stop_if: escalate_when clause 1
    - T5 cells: the prereg's full set in both arms, order alternating by repetition (owner: worker, parallel cells need one worktree each) — output: one cell directory per cell with both prompts and the transcript path — check: `python3 -I evals/distilled-blind/verdict.py --summary evals/distilled-blind/runs | grep -q '^cells='` — stop_if: a cell's transcript is missing so the cost parser cannot attribute it
  - wave 2:
    - T6 judge: two passes per pair, order swapped, another vendor family, sanitized labels (owner: engineer) — output: a verdict per pair and a disagreement count — check: `test -f evals/distilled-blind/runs/judged.jsonl && wc -l < evals/distilled-blind/runs/judged.jsonl` — stop_if: the judge model is not in the owner's allowlist
    - T7 cost: `spend.py` over the transcripts, table into `cost.md` with the command quoted (owner: worker) — output: minutes and tokens per arm, per cell — check: `test -f .monows/research/poteto-distilled/cost.md && grep -q 'spend.py' .monows/research/poteto-distilled/cost.md` — stop_if: `CLAUDE_PROJECT_DIRS` cannot isolate the eval's directories
  - phase check: `python3 -I evals/distilled-blind/verdict.py --summary evals/distilled-blind/runs && test -f .monows/research/poteto-distilled/cost.md`
- phase_slug: `report`
  status: planned
  - goal: R7 | depends_on: run
  - surfaces: `.monows/research/poteto-distilled/eval-result.md`, this plan's `## Log` | avoided: `skills/**`
  - escalate_when: the result is `inconclusive` and the owner wants a second design before any skill change
  - wave 1:
    - T8 verdict: the result file — arms, cells, promote threshold, per-pair outcomes, minutes and tokens per arm, one verdict per family (`adopt` / `adapt` / `reject` / `inconclusive`) and a "not measured" list (owner: engineer) — output: a file a reader can check without the transcripts — check: `test -f .monows/research/poteto-distilled/eval-result.md && grep -qi 'not measured' .monows/research/poteto-distilled/eval-result.md` — stop_if: a claimed number has no artifact behind it
    - T9 owner decision: record the owner's read of the result in `## Log`; no skill edit here (owner: HITL) — output: one Log decision line naming which of the other three plans, if any, proceeds first — check: `grep -q 'eval verdict' .monows/plans/active/distilled-eval.md` — stop_if: the owner has not read the result
  - phase check: `test -f .monows/research/poteto-distilled/eval-result.md && grep -q 'inconclusive' .monows/research/poteto-distilled/eval-result.md`

## Log
- 2026-12-18T02:35:00Z — prereg — decision — owner 2026-12-18: prereg numbers are runner model opus, promote when arm A wins at least 5 of 6 pairs with both judge passes agreeing, else inconclusive, per-cell cap 20 minutes; this run stops after prereg, since models.json judges hold no other vendor family and the owner has not named a judge
- 2026-12-18T02:35:15Z — prereg — start — wave 2026-12-18: one engineer (opus) per plan in its own worktree, branch wave/eval, stuck-after 90 minutes
- 2026-12-18T02:40:36Z — prereg — decision — lead choice, can be undone before the run phase by a re-freeze: the exclusion rule drops no cell; an infrastructure failure is re-run once in a fresh worktree, a second failure scores its pair inconclusive; a cell over the 20-minute cap is judged and flagged, over 40 minutes escalates. The owner has not confirmed it. runs/ is ignored by evals/distilled-blind/.gitignore because the root .gitignore is outside the phase surfaces
- 2026-12-18T02:47:17Z — prereg — decision — baseline: 6eb835ee37b7545e1469055deb46d59870da1c6e python3 -I evals/distilled-blind/prereg.py --verify rc=0
- 2026-12-18T02:47:17Z — prereg — done — T1-T3 by one engineer (opus), branch wave/eval, commits 6aa5e6a (freeze), f8bd777, 6eb835e, fast-forwarded into the main checkout at 6eb835ee37b7545e1469055deb46d59870da1c6e with a clean tracked tree apart from plan files; checks: prereg.py --verify rc=0, leak.py tasks rc=0, leak.py on the leaky fixture rc=1, test_leak.py rc=0, verdict.py --selftest rc=0, prereg.py --check-arms rc=0; red first: test_leak.py failed 5 of 6 before leak.py existed; surfaces: evals/distilled-blind/** only; stop_if: not matched; PASS (DESIGN deviation): two freeze commits, runs/ ignored by a local .gitignore
- 2026-12-18T04:10:56Z — prereg — decision — lead 2026-12-18: the independent verifier returned REQUEST_CHANGES on prereg at ab6ee37 (verdict.py promoted with no cells; a re-freeze passed --verify), so the freeze is replaced before any run. The freeze now in force: frozen_sha256 13767a1f86a06b65890eaa83a1283202746b6e02f54cb2749c6ec27413fcb72e, freeze_commit 073a7a881e9ea035fec7b359b0872b739e13431f. This line is the anchor outside evals/distilled-blind: verify and verdict take --expect with this hash. The numbers from 2026-12-18T02:35:00Z are unchanged
- 2026-12-18T04:46:08Z — prereg — decision — owner 2026-12-18: confirms the exclusion rule as frozen, and asks for a third freeze before the run to close the combining-mark gap in leak.py and bind key.json to the cells; the judge on another vendor family is still to be named by the owner
- 2026-12-18T04:46:08Z — prereg — decision — lead 2026-12-18: the freeze is replaced again before any run, as the owner asked. The freeze now in force: frozen_sha256 1c5111e276784ca313f4a716f352a8e0a780c88505602d90023ae73fee9a6bb8, freeze_commit 9fd4b2972e8c11f29b6e0552408fb67e3c335fa0. It replaces the anchor of 073a7a8; the numbers are unchanged
- 2026-12-19T14:59:04Z — run — decision — owner 2026-12-19: abandon this plan; phases run and report will not be worked, no judge will be named. The plan stays in active/ because the guard needs a close line under completed/ and a close needs every phase done
- 2026-12-22T13:22:49Z — run — decision — owner 2026-12-22: drop this plan with the new abandon verb and move it to completed/; phases run and report were never worked, evals/distilled-blind/ stays in the tree without a result

## Validation
- 2026-12-18T02:47:17Z — phase `prereg` — verdict: APPROVED — mode: gate
  - `python3 -I evals/distilled-blind/prereg.py --verify` — exit 0, prints the frozen fields, "prereg: verified"
  - `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks` — exit 0, "leak: 0 finding(s)"
  - `python3 -I evals/distilled-blind/tests/test_leak.py` — exit 0, "test_leak: 0 failed"
  - scope: on target — only evals/distilled-blind/** changed; no file under skills/
  - proof_classes: output, unit
  - requirements: R1 met (prereg.py --verify) | R2 met (leak.py, test_leak.py; three tasks per the owner's 2026-12-18 answer) | R3 partial (→ run) | R6 partial (→ run)
  - rollback_point: 7b01a2f0f206534695dc2f6db1050a9cc1493811
  - requests: none
  - not_independently_verified: the neutrality of the three task texts beyond the leak detector's word list; the exclusion rule is a lead choice the owner has not confirmed
  - judge: same-session
  - judge_model: claude-fable-5-2
  - judged_sha: 6eb835ee37b7545e1469055deb46d59870da1c6e

- 2026-12-18T04:10:56Z — phase `prereg` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `git diff --quiet 073a7a881e9ea035fec7b359b0872b739e13431f -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks` — exit 0 (exit 1 on a tree with an edited checker, per the verifier)
  - `python3 -I evals/distilled-blind/prereg.py --verify --expect 13767a1f86a06b65890eaa83a1283202746b6e02f54cb2749c6ec27413fcb72e` — exit 0, "prereg: verified" (exit 1 with another hash)
  - `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks` — exit 0, "leak: 0 finding(s)"
  - `python3 -I evals/distilled-blind/tests/test_leak.py` — exit 0, "test_leak: 0 failed"
  - `python3 -I evals/distilled-blind/tests/test_verdict.py` — exit 0, "test_verdict: 0 failed"
  - scope: on target — only evals/distilled-blind/** changed; no file under skills/
  - proof_classes: output, unit, integration (test_verdict.py runs verdict.py and the freeze check end to end on the fixtures)
  - requirements: R1 met (the freeze of 073a7a8, anchored by the Log line of 2026-12-18 and the first proof) | R2 met (leak.py, test_leak.py; three tasks per the owner's 2026-12-18 answer) | R3 partial (→ run) | R6 partial (→ run)
  - rollback_point: 7b01a2f0f206534695dc2f6db1050a9cc1493811
  - requests: 1. evals/distilled-blind/leak.py:24 — a combining mark inside a word (U+034F, U+FE0F, U+0336) passes; the fix needs a third freeze; 2. evals/distilled-blind/verdict.py:206 — key.json is trusted, so an inverted label map flips every outcome (run phase); 3. evals/distilled-blind/prereg.json:94 — the judge choice is outside the hash; 4. evals/distilled-blind/prereg.json:45 — the runner model is the alias "opus"
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-eval) judged in a read-only worktree and a scratch clone; the verifier judged before the git diff proof was added to the p-lines at its own request; the anchor is only as safe as this plan file; the neutrality of the three task texts beyond the leak word list; the exclusion rule is a lead choice the owner has not confirmed
  - judge: independent
  - judge_model: claude-opus-5-5
  - judged_sha: 6db73af736cbd90dd5c7a2d5d456f07d3c30ada8
- 2026-12-18T04:46:23Z — phase `prereg` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `git diff --quiet 9fd4b2972e8c11f29b6e0552408fb67e3c335fa0 -- evals/distilled-blind/prereg.py evals/distilled-blind/verdict.py evals/distilled-blind/leak.py evals/distilled-blind/spend.py evals/distilled-blind/tasks` — exit 0 (exit 1 on a tree with an edited checker)
  - `python3 -I evals/distilled-blind/prereg.py --verify --expect 1c5111e276784ca313f4a716f352a8e0a780c88505602d90023ae73fee9a6bb8` — exit 0, "prereg: verified" (exit 1 with the hash of the earlier freeze)
  - `python3 -I evals/distilled-blind/leak.py evals/distilled-blind/tasks` — exit 0, "leak: 0 finding(s)"
  - `python3 -I evals/distilled-blind/tests/test_leak.py` — exit 0, "test_leak: 0 failed"
  - `python3 -I evals/distilled-blind/tests/test_verdict.py` — exit 0, "test_verdict: 0 failed"
  - scope: on target — only evals/distilled-blind/** changed; no file under skills/
  - proof_classes: output, unit, integration (test_verdict.py runs verdict.py and the freeze check end to end on the fixtures)
  - requirements: R1 met (the freeze of 9fd4b29, anchored by the Log line of 2026-12-18 and the first proof) | R2 met (leak.py refuses Mn, Me and Cf characters; three tasks per the owner's 2026-12-18 answer) | R3 partial (→ run) | R6 partial (→ run)
  - rollback_point: 7b01a2f0f206534695dc2f6db1050a9cc1493811
  - requests: 1. evals/distilled-blind/verdict.py — swapping the whole X and Y entries in both passes, or a lie written into both key.json and cell.json, is accepted; a check that an arm-B cell's brief.md equals its task.md would catch the second (needs a fifth freeze; the owner accepts or fixes before the run); 2. evals/distilled-blind/leak.py — Cc, Co and Cn characters still pass; 3. evals/distilled-blind/prereg.json — the judge choice is outside the hash and the runner model is the alias "opus"
  - proof_gaps: judge: independent is testimony: a separate verifier agent session (ver-eval) judged in a read-only worktree; the verifier judged before the Log anchor and the amended p-lines were written and asked for exactly these; the anchor is only as safe as this plan file; the neutrality of the three task texts beyond the leak word list
  - judge: independent
  - judge_model: claude-opus-5-5
  - judged_sha: c765459808a084569a66b585393ef35c3989b12d
## Current State and Next Action
- active_phase: none
- lifecycle_status: abandoned
- blockers: none
- open_items: none; run and report were never worked, and evals/distilled-blind/ stays in the tree without a result
- exact_next_action: none
