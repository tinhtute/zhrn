# PRs 1 and 2: cut-unused, pstack-names

> Written by a read-only planning agent on 2026-12-22 against `8e6b5350` (0.49.0). It ran no test and changed nothing.
> Corrections made afterwards by the lead, which win over the text below:
> - The owner approved the 43 files on 2026-12-23, so the gate before wave 1 is passed.
> - The 43 paths are in [cut-list.txt](cut-list.txt). The lead recomputed the hash in R1 and the 2,997 lines: both match.
> - Step 0 (`audit-edits`) lands first. It already changes `git/SKILL.md:10`, `work-full.md:25` (only if the owner accepts H12), `scripts/ci/plan-invariants.tsv:61` and the ADR links in `skills/stages/README.md` and `check-review.md`, so skip those here.
> - `judge_profile` leaves `guard.ts` in plan 3a, task T3.
> - "Delete" means `trash` plus staging the removal. The owner's rules forbid `rm`.
> - The owner accepted all 14 owner edits, H12 included, so `work-full.md:25` is done in step 0.
> - `distilled-eval.md` was closed by #449 and now sits in `plans/completed/`. The two notes about it below need no action.
> - PR 2 starts after PR 1b ([01b-03c-behaviour-and-tests.md](01b-03c-behaviour-and-tests.md)), beside 3a. PR 1 changes no behaviour except the three removals it names; 1b records what is left.

PLAN INPUT FOR PR 1 AND PR 2 (HEAD 8e6b5350). I ran no test, build or measurement and changed nothing. "Dry-run" below means I ran the grep pattern read-only at HEAD. Durations are not verified.

Both PRs are lane high-risk: they touch `scripts/ci/**` and `skills/poteto/**` (AGENTS.md:108). Each needs `escalate_when` and an independent judge. PR 2 starts only after PR 1 is merged, because they share about 15 files.

==================================================
PR 1
==================================================
SLUG: cut-unused | outcome: the repository no longer carries the teamwork verb, its playbook, the sub-lead agent, judge profiles as data, or guides nobody opens. | success_signal: exactly the 43 approved files are gone and every gate command in AGENTS.md passes.

CUT LIST, group 1: "cut" (43 files, 2,997 lines, all tracked at HEAD)

A. `zhrn teamwork`: decided. In 60 days it was run 0 times in work sessions and 3 times in dev sessions (conformance only).
- cli/src/teamwork/{cli,conformance,herdr,mock,pi,rex,stub,types}.ts (8)
- cli/tests/unit/teamwork/{conformance,herdr,pi,rex,runtime}.test.ts (5)
- cli/tests/formal/teamwork-cli/TRIAGE.md
- cli/tests/formal/teamwork-conformance/{TRIAGE.md,conformance.fc.ts,conformance.props.ts,conformance_broken.fc.ts}
- cli/tests/formal/teamwork-herdr/TRIAGE.md
- cli/tests/formal/teamwork-mock/{TRIAGE.md,mock.fc.ts,mock.props.ts,mock.qnt,mock_broken.fc.ts,mock_broken.qnt}
- cli/tests/formal/teamwork-pi/TRIAGE.md and cli/tests/formal/teamwork-rex/TRIAGE.md
- cli/tests/formal/teamwork-stub/{TRIAGE.md,stub.fc.ts,stub.props.ts,stub_broken.fc.ts}
- cli/tests/formal/teamwork-types/TRIAGE.md (formal total: 19)
- cli/tests/fixtures/{fake-herdr,fake-rex,stub-agent,teamwork/fake-pi.ts} (4; only the tests above read them)
- cli/tests/unit/runtime/{registry,stub-agent}.test.ts (2; the first imports TEAMWORK_RUNTIMES, the second tests the stub fixture)
- skills/poteto/playbooks/teamwork.md (1; not opened in the logs)

B. agents/sub-lead.md: 0 dispatches, against verifier 662, engineer 167, worker 145, scout 39, architect 15. Its dispatchers are teamwork.md:10, :24 and the work-swarm.md:66 table row.

C. skills/tools/git/references/{branch-management,gh-cli-guide}.md: decided. Not seen. The only link is the last sentence of git/SKILL.md:10.

D. skills/tools/librarian/references/examples.md: NEW, found by the link scan.
- It is the only one of the 115 tracked files under skills/ and agents/ that nothing links to.
- It was not seen in the logs, and its line 46 names a file that does not exist.

Cut as text inside kept files:
- `judgeProfiles` (models.json:62-71) and `judge_profile`: no plan's Validation entry ever carried it.
- The `kind` field of runtime profiles: it only means "a teamwork adapter exists".
- Swarm level L5 (work-swarm.md:33-36).
- Dead ADR links: no docs/ directory is tracked.

CUT LIST, group 2: "not seen but keep"
- Playbooks babysit, hillclimb, pause, perf, refactoring: routed from poteto/SKILL.md; rare events.
- poteto/references/brief.md: SKILL.md:32, how, brainstorm-lock.md:52, test-brief-card.sh, skills-ci.yml:21.
- poteto/scripts/bench.sh: used by hillclimb and perf.
- NOTICE.md in poteto, hunt, learn, think, read: licence text.
- All hunt references and hitl-loop.template.sh: hunt/SKILL.md, stages/README.md:62.
- think design-it-twice, mode-evaluation, mode-triage: think/SKILL.md.
- how/references/explorer-brief.md: the how skill.
- create-verify maintain.md: the skill's second mode.
- librarian citation-rules, gh-patterns, output-format, gh-search.sh: SKILL.md, test-skill-scripts.sh.
- read-methods.md and fetch_local.py: read/SKILL.md, fetch.sh.
- technical-writing.md: test-writing-rules.sh, ship.md, handoff.md.
- Skill arena: swarm.md:11. Skill reframe: grill needs it (stages/README.md:51). Skills learn and librarian: the user starts them.
- Every zhrn verb except teamwork was seen in the logs. `zhrn runtime detect` stays: swarm.md:4 and work-swarm.md:58 call it.

REQUIREMENTS (`<base>` = the plan's `base:` SHA)
- R1: exactly the approved files are deleted | acceptance: `test "$(git diff --name-only --no-renames --diff-filter=D <base> HEAD | LC_ALL=C sort | git hash-object --stdin)" = f7937c94e22db5a9a5bd41532106272673471c77`
  - The hash is of the 43 paths, one per line, sorted. If the owner drops a file, recompute it with `git hash-object --stdin`.
  - The deletions must already be committed when this proof runs.
- R2: nothing outside history names teamwork | acceptance: `! git grep -n -I -i teamwork -- . ":!.monows/plans" ":!.monows/research/poteto-distilled" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures/check" ":!cli/tests/unit/plan/block.test.ts" ":!scripts/ci/fixtures/upstream-ledger" ":!site"`
- R3: CLI and runtime profiles work without the verb and without `kind` | acceptance: `cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime`
- R4: runtime profiles name no deleted adapter | acceptance: `! git grep -nE "TeamworkRuntime|src/teamwork|zhrn-stub|ZHRN_STUB|kind" -- cli/src/runtime`
- R5: the formal report matches cli/src | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report`
- R6: sub-lead is gone except from the retire list | acceptance: `! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"`
- R7: a machine that has sub-lead installed loses it on reinstall; a user's own agent of that name stays; the table reports a leftover | acceptance: `bash scripts/ci/test-reinstall-all.sh` (new cases)
- R8: judge profiles are gone from data, scripts and skills | acceptance: `bash scripts/ci/test-agent-models.sh && ! git grep -nE "judge_profile|judgeProfiles" -- models.json scripts skills agents`
- R9: Never Block on the Human lives in a kept step, with its citation | acceptance: `grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh`
- R10: no swarm level L5 is left | acceptance: `! git grep -nE "L5|Standing Orders|ZHRN_SUPERVISOR_TICK" -- skills/stages skills/poteto`
- R11: no link to deleted docs or guides | acceptance: `! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"`

NON-GOALS
- cli/src/plan/** and cli/tests/unit/plan/** (PR 3's writers own them; see HAND-OFFS).
- check-review.md, site/, any rename, any new verb, cli/src/runtime/detect.ts rules.
- History: plans/completed, CHANGELOG entries, evals, frozen fixtures, dated research.
- ADR numbers in code comments (test-guards.sh:76, install-git-hooks.sh:137 and :591, skills-ci.yml:4, cli.test.ts:116 and :120): the rule stands beside each one.

TASKS (one branch, one phase `cut`; agents stage their work, the lead commits)

Gate before wave 1 (lead): the owner approves the 43-file list. Nothing is deleted before that.

Wave 1, all four at once, no shared file:

T1 CLI cut (owner: engineer)
- Writes: `git rm` of the 38 cli/ files; cli/src/cli.ts, cli/src/cli-installer.ts, cli/src/runtime/{profile.ts,cli.ts,runtimes.json}, cli/docs/CONTRACT.md, cli/tests/unit/cli.test.ts, cli/tests/unit/runtime/profile.test.ts, cli/tests/formal/runtime-profile/**, cli/tests/formal/runtime-detect/detect.tlats, .monows/research/tla-ts/README.md.
- Produces: no verb, no `kind`, and pi, rex and herdr profiles that say what the agent does by hand.
- Check: R3, R4, R5.
- Stop if: anything outside cli/src/teamwork imports it, except cli.ts and the listed tests.

T2 Playbook, principle and notices (owner: engineer)
- Writes: `git rm` teamwork.md; skills/poteto/{SKILL.md,NOTICE.md,playbooks/autopilot.md,playbooks/swarm.md}; skills/stages/README.md; work-swarm.md; check-risk.md; retro/references/retro.md; scripts/ci/test-notice-pin.sh; scripts/ci/fixtures/notice-pin/*.md.
- Also makes the fixture loop (test-notice-pin.sh:118-122) require each fixture's own failure message.
- Check: R9, R10 and `python3 -I scripts/ci/upstream-ledger.py --selftest`.
- Stop if: a sha the ledger cites would leave NOTICE.

T3 Dead links and guides (owner: worker)
- Writes: `git rm` of the two git guides and librarian examples.md; git/SKILL.md, work-full.md, scripts/ci/plan-invariants.tsv, .claude/skills/verify-zhrn/features/{README,pr-state}.md, .monows/PROJECT.md.
- Check: `! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills/tools skills/stages/work scripts/ci/plan-invariants.tsv`
- Stop if: another file links to one of the three.

T4 Roles (owner: engineer)
- Writes: `git rm` agents/sub-lead.md; models.json, scripts/ci/test-agent-models.sh, check-validation.md, onboard/references/rows.md, scripts/install-agents.sh, scripts/reinstall-all.sh, scripts/ci/test-reinstall-all.sh.
- Produces: LEGACY_AGENTS as `name=<start of description>` entries, the same shape as RETIRED_SKILLS; `install-agents.sh --retired`, which only lists leftovers; one table row that calls it.
- Entry: `sub-lead=Sub-coordinator for a mono swarm program`. The `mono-*` names keep an empty marker. `lead` keeps its present marker.
- Check: R7, R8.
- Stop if: a fixture user file named sub-lead.md with another description would be renamed.

Wave 2 (waits for T1-T4):

T5 Lead: edits AGENTS.md:11 (drop `sub-lead`), README.md:56 and :70 (sixteen playbooks), and CHANGELOG.md. The owner sees the AGENTS.md diff before commit.

Phase check (lead): R1-R11, then test-zhrn-ts.sh, validate-skills.sh, test-plan-invariants.sh and the full test-formal-pilot.sh. Keep these out of the R lines: the full suite can pass the 300 s proof limit.

HAND-OFFS
- To PR 3 (guard owner): remove `judge_profile` from the guard.
  - guard.ts:92-94, 598-600, 630-649, the call at 795, 974, 980, 984, 1149-1153, 1163-1192, 1412, 1457.
  - guard.test.ts:325-349, 551-566, 1350-1378.
  - Past answers cannot change: no entry ever used it, and `judgePolicyOf` (guard.ts:1179) ignores unknown keys in an older models.json.
  - PR 3's replay over past plan commits is the proof.
- To whichever PR lands the owner's check-review.md edit: delete HEAD line 22 ("Rationale and rejected alternatives: ADR 0018.").

FACTS
- Verb dispatch: cli.ts:72-81. Help text: cli-installer.ts:32, :36.
- CONTRACT.md:7, 8, 14, 47 name teamwork; :19 "the other six" becomes five. ADR links at :11, :41, :112. Line :99 (`docs/decisions/`) describes consumer repositories and stays.
- `kind`: profile.ts:16-17, 43, 59; runtime/cli.ts:17 prints it; runtimes.json:7, 29, 51, 77, 99, 121.
- runtimes.json adapter wording: :14, :19, :22, :106, :108, :131, :133.
- teamwork links in kept skills: poteto/SKILL.md:3, :30; autopilot.md:2; swarm.md:13; stages/README.md:29; retro.md:142; work-swarm.md:33-36, :87.
- After L5 goes: work-swarm.md:47 "at L4 or above" becomes "at L4"; check-risk.md:21 "at L4 or L5" becomes "at L4".
- sub-lead readers: models.json:55-60, AGENTS.md:11, README.md:56, NOTICE.md:59, work-swarm.md:58 and :66, rows.md:21. After the cut no harness agent may start agents.
- Never Block on the Human, target: work-swarm.md § Aggregate, a new unnumbered paragraph inserted at line 96 (between :95 and step 1 at :97), so step numbers do not move. Step 1 is where a BLOCKED report is answered or sent to the owner. Text:
  "**Never Block on the Human:** ask the owner only for a real decision: an irreversible action, a product or preference call no experiment settles, a dead end that survived a replan, or a PR Land leaves for review. Rebases, retries, CI flakes, review triage and "keep going?" never reach the owner."
- Its citation: NOTICE.md:12 drops teamwork.md, keeps autopilot.md with its source, and adds the clause "; `skills/stages/work/references/work-swarm.md` takes its Never Block on the Human rule from the same source". The word "its" lets the clause borrow version, commit and licence from the row's first clause.
- NOTICE.md:22 must keep sha `2f87c85` (the ledger needs it) and be reworded without "teamwork" and "Standing Orders". Rows :50 and :59 go.
- `--check-report` lists `git ls-files cli/src` (test-formal-pilot.sh:63). _lib/report.ts:66-70 wants exactly one Triage row per listed file and none for others; :84-94 want one Results row per "fits" cell. Deletions must therefore be staged first. Rows to remove: tla-ts/README.md:90-97 and :142-145.
- The owner's uncommitted check-review.md edit adds text after HEAD lines 7 and 9. It does not touch line 22.

PINS (must change in this PR)
- test-notice-pin.sh:35: the teamwork entry goes; add `skills/stages/work/references/work-swarm.md|skills/stages/work/references/work-swarm.md`.
- The 7 notice-pin fixtures: line 13 in six, line 12 in dropped-row.md.
- plan-invariants.tsv:61 greps "ADR 0017" in work-full.md. Change it to `grep -q "Enforcement is prompt-level" skills/stages/work/references/work-full.md`.
- test-agent-models.sh:66-77 (judgeProfiles block) goes.
- cli.test.ts:54-97 (4 tests) goes, with its unused imports.
- profile.test.ts:22, 32, 36; profile.props.ts:19, 33; detect.tlats:16-18.
- "8 single defects" becomes 7 in runtime-profile/TRIAGE.md:13 and tla-ts/README.md:141.
- tla-ts/README.md:5, 11, 13: copy check counts and timings from the script's printed output, not by arithmetic.
- The test-reinstall-all.sh stub of install-agents.sh (from line 84) must answer `--retired`.
- cli-ci.yml already watches install-agents.sh and reinstall-all.sh, so no workflow edit is needed.

RISKS
- `zhrn teamwork` disappears and `zhrn runtime detect` text output loses "(code)" or "(profile)". Both are visible CLI changes: CHANGELOG entry and a minor version at the next release.
- guard.ts keeps a dead branch until PR 3. Notice: PR 3's own grep requirement.
- A negative `git grep` also passes on a typing error in the command. The judge must first see each one fail at `<base>`.
- If master is merged into the branch, R1 counts other PRs' deletions. Rebase, or refresh `<base>`.
- PR 4 also edits tla-ts/README.md and formal folders. Merge PR 1 first; PR 4 rebases.

OPEN (owner)
1. Approve the 43-file list, including the two not decided before: agents/sub-lead.md and librarian/references/examples.md. Recommendation: yes to both.
2. The two diagrams in site/assets show teamwork and old names, and PR 7 changes names again. Recommendation: fix only the README text now and redraw once after PR 7.

SIZE: 43 files deleted (2,997 lines), about 44 edited; roughly +150 / -3,150 lines.

==================================================
PR 2
==================================================
SLUG: pstack-names | outcome: skills, playbooks and the challenger agent carry pstack's names everywhere, and machines with old names lose them on reinstall. | success_signal: no old name is left outside history, the review rules cover the renamed folder, and a reinstall over old names leaves only new ones.

REQUIREMENTS
- R1: old paths are gone, new ones complete | acceptance: `test -z "$(git ls-files skills/poteto skills/reason/ambition skills/tools/create-verify agents/architect.md)" && test "$(git ls-files skills/poteto-mode skills/reason/sharpen skills/tools/create-verification-skill agents/challenger.md | wc -l)" -eq 31 && test "$(git ls-files skills/poteto-mode/playbooks/shipping.md skills/poteto-mode/playbooks/perf-issue.md skills/poteto-mode/playbooks/pause-safely.md skills/poteto-mode/playbooks/sharpen.md | wc -l)" -eq 4`
- R2: no old path is left | acceptance: `! git grep -nI -E "skills/poteto([^-]|$)|poteto/(playbooks|references|scripts)|reason/ambition|tools/create-verify|agents/architect|(^|[^[:alnum:]-])(ship|perf|pause|ambition)[.]md" -- . ":!.monows" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/ci/fixtures/upstream-ledger" ":!site"`
- R3: no old skill or agent name is left | acceptance: `! git grep -nI -E "(^|[^[:alnum:]/-])(poteto|Poteto|ambition|Ambition|create-verify|architect)([^[:alnum:]-]|$)" -- . ":!.monows" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/ci/fixtures/upstream-ledger" ":!site" ":!skills/poteto-mode/NOTICE.md" ":!skills/reason/sharpen/references/depth.md" ":!scripts/reinstall-all.sh" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh"`
- R4: no old playbook name is left in prose | acceptance: `! git grep -nE "[^[:alnum:][:space:]/\"](ship|perf|pause)[^[:alnum:][:space:].-]|Playbook: (ship|perf|pause|ambition)$|refactoring, perf,|research, ship,|ship stage" -- skills agents AGENTS.md README.md llm.txt cli/src/pr ":!skills/poteto-mode/NOTICE.md" ":!skills/tools/git/SKILL.md"`
- R5: the renamed folder keeps its review rules | acceptance: `cd cli && bun test tests/unit/check/risk.test.ts`
- R6: a reinstall removes poteto, ambition, create-verify and the architect agent when they are ours, keeps a user's own, and leaves no dangling link | acceptance: `bash scripts/ci/test-reinstall-all.sh` (new cases)
- R7: attribution and agent policy follow the names | acceptance: `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-agent-models.sh`
- R8: scripts that open renamed files still work | acceptance: `bash scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-brief-card.sh`
- R9: live pointers in research follow | acceptance: `! git grep -n "skills/poteto/" -- .monows/research/poteto-distilled/README.md .monows/research/poteto-distilled/upstream-cursor.md`

I dry-ran the R2-R4 patterns at HEAD. They find the known hits.
- False hits, excluded: git/SKILL.md:52 (commit type `perf`), the quoted "ship" and "pause" in the two playbooks' second lines, and the article title in depth.md:2.
- Not dry-run: R4's last three alternatives and its added double-quote exclusion.

NON-GOALS: aliases; changes to what any step does; site/ images; .monows/plans/completed; dated research; evals; frozen fixtures; `autopilot` (PR 7); the commit type `perf`; `ship` as a verb.

AGENTS.md DIFF (lead only; the owner sees it before commit)
Line 11, two replacements:
  `skills/poteto/` becomes `skills/poteto-mode/`
  `architect` becomes `challenger` in the agent list
Line 103:
-Read by the land step of `skills/poteto/playbooks/ship.md` and the rubric in `skills/stages/check/references/check-risk.md`.
+Read by the land step of `skills/poteto-mode/playbooks/shipping.md` and the rubric in `skills/stages/check/references/check-risk.md`.
Lines 107-108:
-- Always-review paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, skills/stages/check/**, models.json, agents/**, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto/**
-- High-risk paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto/**
+- Always-review paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, skills/stages/check/**, models.json, agents/**, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto-mode/**
+- High-risk paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, cli/src/check/**, cli/src/plan/**, cli/src/paths/**, skills/poteto-mode/**

TASKS (one branch, one phase `rename`)

Wave 1:
T1 Move (owner: worker)
- Does `git mv` only, no text edits: the three skill folders, agents/architect.md, and playbooks ship to shipping, perf to perf-issue, pause to pause-safely, ambition to sharpen.
- Check: R1.
- Do not commit yet: the hook runs validate-skill.sh, which refuses a `name:` that differs from its folder (validate-skill.sh:177).
- Stop if: a target path already exists.

Wave 2 (all wait for T1, no shared file):
T2 Router and notices (owner: engineer)
- Writes: skills/poteto-mode/**, scripts/ci/test-notice-pin.sh, scripts/ci/fixtures/notice-pin/*.md.
- Check: `bash scripts/ci/test-notice-pin.sh` and `python3 -I scripts/ci/upstream-ledger.py --selftest`.
- Stop if: a file loses its source, commit or licence.

T3 Other skills (owner: worker)
- Writes: skills/reason/sharpen/**, skills/tools/{create-verification-skill,onboard,technical-writing}/**, skills/stages/** (the files listed below), llm.txt, .claude-plugin/plugin.json.
- grill.md and brainstorm.md must say exactly: dispatch the read-only `challenger` agent.
- Check: `bash scripts/ci/validate-skills.sh`.
- Stop if: a body passes the 160-line cap.

T4 Agent and retirement (owner: engineer)
- Writes: agents/challenger.md, models.json, cli/src/runtime/runtimes.json, scripts/ci/test-agent-models.sh, scripts/install-agents.sh, scripts/reinstall-all.sh, scripts/ci/test-reinstall-all.sh.
- RETIRED_SKILLS gains:
  "poteto=Entry router: match a task to one of"
  "ambition=Rewrite a task so it is done to a field-leading standard"
  "create-verify=Generate or maintain a project verify-* skill"
- LEGACY_AGENTS gains: `architect=Read-only design challenger for a hard-to-reverse trade-off`
- The new test must use the real layout: a folder in ~/.agents/skills and a symlink to it in ~/.claude/skills.
- Check: R6. test-agent-models.sh passes only after T3.
- Stop if: a user's own skill or agent of the same name would be removed.

T5 Scripts and tests (owner: worker)
- Writes: .github/workflows/skills-ci.yml, scripts/ci/{test-brief-card.sh,test-guards.sh,test-skill-scripts.sh,upstream-intake.py,upstream-ledger.py}, scripts/ci/fixtures/writing-rules/{bad-e4-person,good-pr-body}.md, cli/tests/unit/check/risk.test.ts, cli/src/pr/index.ts (comment, line 1), .monows/research/poteto-distilled/{README.md:5,upstream-cursor.md:3}.
- Check: R8, R9 and `bash scripts/ci/test-guards.sh`.
- Stop if: a test needs a logic change.

Wave 3:
T6 Lead: AGENTS.md, README.md:56, :67, :68, :70, CHANGELOG.md; then R1-R9, then one commit with moves and edits together. Phase check: test-zhrn-ts.sh and the full AGENTS.md gate list.

FILES AND HITS (matching lines per file at HEAD; PR 1 removes some of them first)
poteto:
- .claude-plugin/plugin.json 1, skills-ci.yml 2, AGENTS.md 4, README.md 3, llm.txt 1 ("Poteto"), risk.test.ts 2
- test-brief-card.sh 2, test-guards.sh 6, test-notice-pin.sh 12, test-skill-scripts.sh 1
- upstream-intake.py 5 (change :4, :16, :79; the rest is `poteto-distilled`), upstream-ledger.py 4 (change :9, :106, :147)
- bad-e4-person.md 1, good-pr-body.md 2, notice-pin fixtures 3 each (dropped-row 2)
- poteto/NOTICE.md 4, poteto/SKILL.md 1, ambition/SKILL.md 1, stages/README.md 3, brainstorm-lock.md 1, check-risk.md 1, check.md 1, retro/SKILL.md 1
- research README.md:5 and upstream-cursor.md:3
ambition: test-skill-scripts.sh 1, NOTICE.md 1, poteto/SKILL.md 1, playbooks/ambition.md 3, ambition/SKILL.md 3 (:2, :8, :31), lint-prompt.sh 1
create-verify: llm.txt 1, 7 notice-pin fixtures 1 each, test-notice-pin.sh 2, NOTICE.md 3, stages/README.md 1, check-exercise.md 1, its SKILL.md 1, onboard/SKILL.md 2, rows.md 2
architect: AGENTS.md 1, README.md 1, agents/architect.md 1, runtimes.json 1, models.json 2, test-agent-models.sh 3, NOTICE.md 1, brainstorm.md 1, grill.md 1, rows.md 1
Playbook files (ship, perf, pause, ambition .md): AGENTS.md 1, risk.test.ts 1, notice-pin fixtures 2 each (dropped-row 1), bad-e4-person.md 1, test-notice-pin.sh 3, test-skill-scripts.sh 7, NOTICE.md 2, poteto/SKILL.md 4, autopilot.md 3, babysit.md 1, session-pickup.md 1, stages/README.md 2, check-risk.md 1
Playbook names in prose: poteto/SKILL.md:3; the headings of ship, perf, pause and ambition; babysit.md:2; hillclimb.md:2, :7, :10; technical-writing/SKILL.md:8; cli/src/pr/index.ts:1
Left as history:
- plans/active/distilled-eval.md 16, the rest of research/poteto-distilled, research/formal-verification
- CHANGELOG, evals, cli/tests/fixtures/check and plan-corpus, upstream-ledger fixtures

FACTS
- `zhrn check risk` compares with --no-renames (risk.ts:207, :240), so the deleted old paths still match the base policy on this PR. The new rule applies from the merge on.
- risk.test.ts:186-188 reads this repository's AGENTS.md and lists the poteto paths. Changing both together is what proves the folder keeps its rules.
- The three installed skill descriptions and both installed agent descriptions (architect, sub-lead) start with the markers above, checked on this machine.
- distilled-eval.md: none of its lines names a renamed path, so it does not block this PR.
- NOTICE name table: rows :44-47 and :51 go, since the names now match. :55 (homonym) is rewritten for `challenger` or dropped. :60 stays as "split". Upstream mentions at :13 and :28 stay.
- ~/.claude/CLAUDE.md, rules and settings.json name none of the old names.

PINS
- test-agent-models.sh:54-60 (literal `architect` sentence), :11-15 and :37-45 (rows equal files; readOnly list, models.json:17).
- test-notice-pin.sh:22-38, :123-124. skills-ci.yml:21 (path filter for brief.md).
- test-skill-scripts.sh:30, :172. test-brief-card.sh:124. upstream-intake.py:16. upstream-ledger.py:106, :147.
- test-guards.sh:637-700 uses synthetic repositories; the text changes, the logic does not.

RISKS
- pstack installed beside zhrn would now collide on `poteto-mode` (the reason recorded at NOTICE.md:44). Record it in NOTICE.
- `/poteto` stops working; muscle memory and other repositories' notes may still use it. The CHANGELOG names the new command.
- A retired folder is trashed but its symlink stays, or the reverse. The R6 test must check both.
- `npx skills` may keep the old names in its own lock file. Not verified; look after the first real reinstall.
- monoclaudian may name old skills. Not verified; it is another repository.

OPEN (owner)
1. The typed command changes from `/poteto` to `/poteto-mode`, because the command is the folder name. Recommendation: yes; it follows from "same names, no aliases".
2. The playbook `ambition.md` becomes `sharpen.md`, although it was not in the list. Decided yes unless the owner objects: it only runs that skill.

SIZE: 31 files moved, about 40 more edited; roughly +130 / -120 lines apart from the moves.
