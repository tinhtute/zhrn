# hook-guard scout report (read-only)

Source report for `README.md`, 2026-12-19. A scout wrote it; the lead re-read the lines the note cites. One correction: the bash and TypeScript conventional-commit rules share the type list but not the regex. The TypeScript copy accepts `!` before the colon and the bash copy does not (finding L1 in the note).

## Components
- scripts/install-git-hooks.sh:13-338 ZGUARD-CORE block, re-extracted on every hook run (wrapper check at :404, :602).
- install-git-hooks.sh:44 zhrn_plan_usable: zhrn on PATH and zhrn plan --help succeeds.
- install-git-hooks.sh:48 zhrn_plan_touched: git diff names under .monows/plans/; git error counts as touched.
- install-git-hooks.sh:60 zhrn_push_skips_proofs: pre-push only; proves the branch is not the remote default (ZHRN_DEFAULT_BRANCH, or live ls-remote --symref at :90-91), then allows --no-proofs.
- install-git-hooks.sh:107 zhrn_guard_plan: delegates to zhrn plan guard; without zhrn refuses plan-touching changes with an install command (:123-133); old zhrn (exit 2) falls back to full re-run (:114-118).
- install-git-hooks.sh:136 zhrn_guard_revspec: single source of base/head (staged HEAD:index; push uses ZHRN_BEFORE_SHA; pr uses merge-base); fails closed if no base.
- install-git-hooks.sh:178 zhrn_bun_test_paths: grep of test/spec filenames in the range.
- install-git-hooks.sh:187 zhrn_guard_bun_hollow_tests: runs scripts/workflow/bun-hollow-tests.ts (from head via git show) under bun; fails closed if bun or checker missing.
- install-git-hooks.sh:220 zhrn_guard_staged_secrets: regex for AWS key, private key header, url-credentials on added lines; secret-bearing filenames (.env, *.pem, *.key, *.p12); *.example/*.sample/*.template exempt from filename and url checks.
- install-git-hooks.sh:270 zhrn_guard_staged_commit: plan guard --staged, secrets, hollow tests on the index.
- install-git-hooks.sh:284 zhrn_validate_staged_skills: checkout-index of whole index into a temp dir, runs scripts/ci/validate-skill.sh on each staged SKILL.md.
- install-git-hooks.sh:388 pre-commit wrapper; :435 prepare-commit-msg; :480 commit-msg (conventional subject regex :519-529, then zhrn_guard_plan HEAD : --trailer check at :530); :537 pre-merge-commit; :584 pre-push (ref loop :625-643); :656 main.
- cli/src/plan/guard.ts header :5-22 (rule list R2 R3 R4 R6 R7 R8 H3; env never relaxes a rule); :165 proofIsTrivial; :194 proofRefusals (R7 then R2, cargo 0-tests check :210); :265 judgeRefusal (R3/H3/R8); :296 closeRefusals; :343 checkBlock; :1185-1186 real git deps via Bun.spawnSync per call; :1230 runProof = sh -c at repo root, 300000 ms timeout.
- cli/src/plan/refuse.ts:48 refuse(ctx, r): prints refusal, returns EXIT.REFUSED (grep only).
- cli/src/plan/trailer.ts:8-9 CONVENTIONAL_TYPES and regex (same list as bash at install-git-hooks.sh:520); :14-21 PlanTrailer / trailerLine; :24 phaseDone; :36 trailerPhase.
- cli/src/plan/gitread.ts:14 spawnSync import; :592 spawnSync git cat-file --batch for blob reads (grep only).
- .github/workflows/cli-ci.yml:97-117 hook-guard job runs scripts/ci/test-guards.sh; :145-190 plan-guard-range job runs zhrn plan guard --range base..head (about :185).

## Flow
Pre-commit: wrapper (:393-429) checks staleness, extracts core (from staged installer if the commit changes it, :411-417), sources it, runs zhrn_guard_staged_commit (:425): plan guard --staged, secrets scan, hollow tests on index; then zhrn_validate_staged_skills (:428).
Commit-msg: same extraction (:496-515); bash conventional-subject check (:519-529); zhrn plan guard --trailer check <msgfile> (:530).
Pre-push: reads refs from stdin (:611); pushed HEAD installer bytes are the source (:615); per refs/heads/ ref: zhrn_guard_revspec pr (:631), empty-tree fallback when no default branch exists (:633-634); hollow tests (:640); zhrn_guard_plan base head --range base..head (:642), with --no-proofs when zhrn_push_skips_proofs holds (:111).

## Boundaries
Inputs: git index and refs; hook stdin; env ZHRN_DEFAULT_BRANCH, ZHRN_BEFORE_SHA, ZHRN_HEAD_SHA, ZHRN_BASE_REF; models.json read as a blob at the lower bound (guard.ts:1025); AGENTS.md (R6 path rules); .monows/plans/ files. Outputs: exit codes, stderr refusals, sh -c proof subprocesses.

## Cost
- Proof re-execution: guard.ts:205-206 runs every proof of each new approvable line; skipped only at pre-push for proven non-default branches (install-git-hooks.sh:111, guard.ts:201-203).
- Git spawns: one Bun.spawnSync per call (guard.ts:1186). Judge range runs merge-base, patch-id and git log -p lower..upper (guard.ts:805-821), which grows with history.
- Bash: ls-remote per pre-push when ZHRN_DEFAULT_BRANCH is unset (:90-91); one git diff per staged file in the secrets scan (:245); bun spawned once per commit when test files change (:208).
- Numbers are inferred from code shape, not measured.

## Non-obvious
- Hook bodies are baked at install; the core is re-read each run. A stale wrapper forces reinstall (:404; comment cites failures.md 2026-09-16).
- Pre-push deliberately skips re-running proofs for non-default branches (comment :21-26); CI plan-guard-range and pre-commit re-run them.
- Without zhrn, a plan-touching change is refused, but other changes pass silently (:123).
- The conventional-commit list exists twice: bash (:520) and TypeScript (trailer.ts:8-9). I found no test that checks they agree.
- trailer.ts:3: no guarantee depends on the trailer; it is the human log.
- Hollow-test logic is in bash (:187-219) and in scripts/workflow/bun-hollow-tests.ts (called from bash). I did not verify whether CI calls the same checker.

## Files read
- scripts/install-git-hooks.sh: :1-338, :388-435, :480-535, :584-654 (656+ not read)
- cli/src/plan/guard.ts: grep index; :1-25, :190-215, :1185-1240 and grep-selected rule lines (main body not read end to end)
- cli/src/plan/trailer.ts: :1-43
- cli/src/plan/refuse.ts, cli/src/plan/gitread.ts, .github/workflows/cli-ci.yml: grep only
- cli/src/git/: listing only (group.ts, index.ts, scan.ts), not opened

## Open questions
- guard.ts main() and checkBlock rules, end to end, not read.
- refuse.ts formatting and gitread.ts blob reader not read.
- Whether CI runs bun-hollow-tests.ts the same way; whether cli/src/git/ is on the guard path (guard.ts uses its own spawns).
- Cost figures are from code shape, not measured.
