---
zhrn-plan: 1
lane: high-risk
base: a71a7fdd7949783cf99ed2ebb7314d5d085aedac rc=0
until: pr
roles: owner owner
phase: fix
a: goal 1 yes agent a71a7fdd7949783cf99ed2ebb7314d5d085aedac 660af7d13c33
p: fix 1 output,unit,integration	cd cli && bun test tests/unit/plan/no-block.test.ts	cd cli && bun test tests/unit/plan/refusals.test.ts	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-plan-guard.sh
a: goal 2 yes agent ba98b124a645a1ba628b5b76fa9f0b0702898da7 6d58be458537
a: goal 3 yes agent ca2a157f86c080c5caa0973d4bde8a739c3e2a09 25bec1b9957f
v: fix 1 APPROVE_WITH_REQUESTS full independent opus 10b48f75bf3df4cdfc0e44d774d91994c68117da 85ee457ce5fc
---
# old-plan-lane

## Goal
- outcome: an old plan without a block keeps its lane when it gets one, and the refusals about its missing block, its lane or a block that does not fit the old text print commands that lead out.
- success_signal: on a throwaway repository the printed commands, run as printed, end in an accepted commit, and an old high-risk plan never ends up in a lower lane.
- actors: owners and agents that upgrade a repository from 0.49.0 to 0.50.0.
- authority: the owner's request of 2026-12-26 to fix the two defects the review of the whole chain found before 0.50.0 is published.
- assumptions: a header lane zhrn does not know counts as high-risk; R6 of run-contract stays, so a closed old plan still needs a block when it is changed.
- requirements:
  - R1: the guard and `zhrn plan new` refuse a block whose lane is lower than the lane in the old header, also when the same commit edits that header; a higher lane is accepted for a plan without phases, and migrate keeps the lane of the others | acceptance: `cd cli && bun test tests/unit/plan/no-block.test.ts` | source: defect 1
  - R2: the command `zhrn plan migrate` prints when it refuses a plan without phases keeps the plan's lane and is accepted by the guard; for a plan with phases it names migrate, after the fix | acceptance: `cd cli && bun test tests/unit/plan/no-block.test.ts` and `cd cli && bun test tests/unit/plan/refusals.test.ts` | source: defect 1
  - R3: the guard's refusal of an old plan in completed/ prints steps that work: a changed one goes back to what it was, an added or moved one becomes an active plan that migrate can read | acceptance: `cd cli && bun test tests/unit/plan/no-block.test.ts` | source: defect 2
  - R4: every other answer stays | acceptance: `bash scripts/ci/test-behaviour-list.sh` and `bash scripts/ci/test-plan-guard.sh` | source: the rewrite's rule of same behaviour
- non-goals:
  - NG1: publishing 0.50.0.
  - NG2: the other remarks of that review.
  - NG3: the `next` of rules every plan shares, judge, proof and policy rules among them, on a plan already closed and moved to completed/: they print the same text as on master.

## Phases and Verification
- approach: one lane rule in the guard for every block added over an old plan, the same check in `new`, and hints built from the plan's own header. Rejected: letting closed old plans change without a block, because R6 of run-contract forbids it; and sending a changed closed plan through migrate and close, because `close` refused 25 of 34 real old plans tried.
- risks: a plan whose header lane is misspelled now asks for high-risk → the refusal names the header.
- limits: a staged guard sees one commit, so an old header edited under a draft in one commit and the lane lowered in the next pass there; the range guard in CI compares with the merge base and refuses it within one PR. Deleting a plan and adding it again has the same limit for every plan.
- recovery: revert the commit.
- phase_slug: `fix`
  status: done
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/plan/{guard,migrate,refuse,verbs}.ts`, their unit tests, the history replay's list, `cli/docs/CONTRACT.md`, `CHANGELOG.md`, the size row | avoided: everything else
  - escalate_when: the replay shows a new difference on past commits.
  - T1 tests that fail, then the fix — output: R1 to R3 — check: `cd cli && bun test tests/unit/plan/no-block.test.ts` — stop_if: a past plan at HEAD is refused
  - phase check: `cd cli && bun test tests/unit/plan/no-block.test.ts` `cd cli && bun test tests/unit/plan/refusals.test.ts` `bash scripts/ci/test-behaviour-list.sh` `bash scripts/ci/test-plan-guard.sh`

## Log
- 2026-12-26T05:54:31Z — fix — start — the 12 new tests failed on a71a7fdd before the change
- 2026-12-26T05:54:31Z — fix — decision — a changed closed plan goes back to what it was: close refused 25 of 34 real old plans after migrate
- 2026-12-26T06:09:40Z — fix — done — review 1 asked for changes (285abf4d), its five findings are fixed: undo steps for moved and closed plans, drafts of old plans keep the lane, loose header reading, offered lanes, copies
- 2026-12-26T06:26:00Z — fix — done — review 2 asked for changes (0c4bbc63): a comment in the frontmatter hid the lane; fixed with its three small findings, the two-commit limit is written down; 19 planted breaks caught
- 2026-12-26T06:50:13Z — fix — done — review 3 asked for changes (ba98b124): undo steps for a plan migrate can read were a stash that a range ignores; now every refusal over an old plan prints the working steps; its three minor findings are fixed too
- 2026-12-26T07:13:15Z — fix — done — review 4 asked for changes (a1d655e8): the close refusal of a plan already in completed/ named a command that reads active plans only; fixed for every plan, with its two minor findings; 27 planted breaks caught
- 2026-12-26T07:27:44Z — fix — done — review 5 asked for changes (ca2a157f): steps for a plan copied to completed/, bold lane values; the shared gate hints on a closed plan are the same as on master and are now a non-goal (NG3)

## Validation
- 2026-12-26T07:42:08Z — phase `fix` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `cd cli && bun test tests/unit/plan/no-block.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/refusals.test.ts` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - result: APPROVE_WITH_REQUESTS by an independent Opus verifier at 10b48f75, the sixth review; reviews 1 to 5 asked for changes and each finding was fixed and confirmed by the next
  - evidence: 196 cases of a wrong or missing block over an old high-risk plan (9 kinds, 7 places, staged and range) with no lane dropped and the printed steps ending accepted; 288 answers on plans with a block changed no exit code; 14 of 14 planted breaks caught
  - unit: 1546 pass, 1 fail as an unprivileged user (`a signal to zhrn is forwarded`, also red on master on this machine); CI runs it on the pushed commit
  - remaining minors: the printed close steps need a `git add` before the commit, as every zhrn verb does; an old header with two lane lines on a plan with phases migrates with the last one
  - proof_classes: output, unit, integration
  - judge: independent
  - judge_model: opus
  - judged_sha: 10b48f75bf3df4cdfc0e44d774d91994c68117da

## Current State and Next Action
- active_phase: fix
- lifecycle_status: in-progress
- blockers: none
- open_items: close the plan
- exact_next_action: zhrn plan close --plan old-plan-lane
