---
zhrn-plan: 1
lane: high-risk
base: 3cb8111ec0b6fe49fb77cc04a7fcc98347e89060 rc=2
phase: contract
p: contract 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/contract.test.ts	bash scripts/ci/test-formal-pilot.sh	cd cli && bun test tests/unit/plan/lock.test.ts	cd cli && bun test tests/unit/plan/contract-guard.test.ts	cd cli && bun test tests/unit/plan/stop.test.ts	cd cli && bun test tests/unit/plan/no-block.test.ts	cd cli && bun tests/replay/plan-history.ts	cd cli && bun tests/replay/plan-history.ts --forward	cd cli && bun run typecheck && bun test tests/unit/plan	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-plan-consumer.sh	cd cli && bun test tests/unit/plan/verbs.test.ts	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-formal-pilot.sh --check-report
p: contract 2 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/contract.test.ts	bash scripts/ci/test-formal-pilot.sh	cd cli && bun test tests/unit/plan/lock.test.ts	cd cli && bun test tests/unit/plan/contract-guard.test.ts	cd cli && bun test tests/unit/plan/stop.test.ts	cd cli && bun test tests/unit/plan/no-block.test.ts	cd cli && bun tests/replay/plan-history.ts	cd cli && bun tests/replay/plan-history.ts --forward	cd cli && bun run typecheck && bun test tests/unit/plan	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-plan-consumer.sh	cd cli && bun test tests/unit/plan/verbs.test.ts	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-formal-pilot.sh --check-report	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts
v: contract 1 APPROVE_WITH_REQUESTS full independent opus 214dda41dc205208d9359c6a2fc535c666ccb35a 8beda19889fd
---
---
status: active
lane: high-risk
---
# Run contract: one record from the goal to production

## Goal
- outcome: a run carries one contract in its plan block, how far it goes, who decides, who accepts and the answers they gave, and a plan without a block is refused until it is migrated.
- success_signal: the lock is refused until the goal is set, a live run cannot close without the deploy yes on the approved commit and a check of the live version, and the replay against c06c047033dbd905b2dca7a28e037e1fd01d5332 shows only the `no-block` and `ready-set` classes.
- actors: agents that run `zhrn plan`; the owner, who answers deploy and accept in one visit before the merge; the pre-commit guard, the commit trailer and the merge driver.
- authority: PLAN 3b of the rewrite spec (`prs/03-core.md`), with the coordinator's decisions of 2026-12-24 on the gaps found while drafting its tests, which win over it.
- requirements:
  - R1: the block holds `until`, `roles` and `a:` lines that round-trip, every old block keeps its bytes, and one changed byte of the Goal, until or roles changes the contract hash; a broken variant of each formal check fails | acceptance: `cd cli && bun test tests/unit/plan/contract.test.ts` and `bash scripts/ci/test-formal-pilot.sh` | source: PLAN 3b R1
  - R2: `lock` writes nothing without `--confirm` and the current hash; it refuses a missing `--until`, a leftover placeholder in angle brackets outside backticks or inside an acceptance command, a requirement with no backticked command, and `--by agent` on a Goal without an `assumptions:` line | acceptance: `cd cli && bun test tests/unit/plan/lock.test.ts` | source: PLAN 3b R2
  - R3: the guard refuses a contract plan whose Goal, until or roles differ from the last confirmed hash, and a change of the until or roles line | acceptance: `cd cli && bun test tests/unit/plan/contract-guard.test.ts` | source: PLAN 3b R3
  - R4: in a contract plan with phases, every acceptance command is, character for character, a proof in a current proof set, so an amend cannot drop one | acceptance: `cd cli && bun test tests/unit/plan/contract-guard.test.ts` | source: PLAN 3b R4
  - R5: an `until: live` plan cannot close without a deploy yes from the first role and an accept yes from the second on the current hash, and a last live answer that is a yes; `agent` cannot answer deploy or accept; the live answer is written only by the command that runs the check, a failing check writes `no`, and `may-deploy` refuses while a live no stands | acceptance: `cd cli && bun test tests/unit/plan/stop.test.ts` | source: PLAN 3b R5
  - R6: the guard refuses a commit that adds or edits a plan without a block; migrate in place still passes, and the README.md of both plan folders is exempt | acceptance: `cd cli && bun test tests/unit/plan/no-block.test.ts` | source: PLAN 3b R6
  - R7: on the whole corpus only two classes of answers differ from the pinned baseline: `no-block`, and `ready-set` for the longer `next` line of R12 | acceptance: `cd cli && bun tests/replay/plan-history.ts` | source: PLAN 3b R7
  - R8: the pinned baseline refuses every plan in the new form | acceptance: `cd cli && bun tests/replay/plan-history.ts --forward` | source: PLAN 3b R8
  - R9: a block without a contract behaves as today | acceptance: `cd cli && bun run typecheck && bun test tests/unit/plan` and `bash scripts/ci/test-plan-guard.sh` | source: PLAN 3b R9
  - R10: draft, lock, phase, gate and close work in a throwaway repository | acceptance: `bash scripts/ci/test-plan-consumer.sh` | source: PLAN 3b R10
  - R11: `may-deploy` and the live answer refuse a commit in which anything but this plan's file changed after the deploy or the accept commit, or that git cannot resolve, and accept one where only that file changed; close checks the commit on the live line, not HEAD | acceptance: `cd cli && bun test tests/unit/plan/stop.test.ts` | source: PLAN 3b R11
  - R12: `next` lists every phase that can run now, also when another phase is blocked, within the 40-token limit; one ready phase keeps today's line | acceptance: `cd cli && bun test tests/unit/plan/verbs.test.ts` | source: PLAN 3b R12
- non-goals:
  - NG1: running a deploy or a rollback (PR 7).
  - NG2: formal checks as proofs of a plan (PR 4), and refusing stale verdicts (PR 8).
  - NG3: enforcing `until: pr` or `until: merged`, or demanding a contract on every new plan.
  - NG4: starting or watching agents.
  - NG5: a release.

## Phases and Verification
- approach: freeze the grammar, the hash and the trailer names first, then write the guard half and the verb half at the same time against them, then test end to end. The format stays version 1 and gains lines only. Rejected: a new format version, because every existing plan would need a rewrite.
- risks: an answer is declared, not proven, so an agent can type one under the owner's role → the line shows in the diff, and the PR says so; the approved commits are missing in a shallow clone → refuse, never pass; an older installed hook refuses the new lines → it fails closed, and no plan uses them before the release.
- seams: existing: `runVerbWith`, `runGuard`, `planMigration`, `mergeBlocks`, `parseBlock`, `readPlan`. New in `model.ts`: `contractHash`, `lastAnswer`, `answered`, `mayAnswer`, `changedSinceApproval`.
- constraints: every existing block keeps its bytes, and a line the block does not know is malformed; plans are read as latin1 in the verbs and in the guard, so both hash the file's bytes; the signatures of `types.ts` and `model.ts` are frozen after T1; `cli/src` stays within its size, or the overrun is listed.
- recovery: revert the commits of this plan; no existing plan changes form, so none needs repair.
- phase_slug: `contract`
  status: done
  - goal: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12 | depends_on: none
  - surfaces: `cli/src/plan/**`, `cli/tests/unit/plan/**`, `cli/tests/formal/plan-*`, `cli/tests/replay/**`, `scripts/ci/test-plan-*.sh`, `scripts/ci/bench-plan*.sh`, the plan texts of `skills/stages/**`, `WORKFLOW.md` and its mirror | avoided: `cli/src/check/**`, `cli/src/git/**`, `cli/src/pr/**`, `.monows/plans/completed/`
  - escalate_when: an existing block serialises to other bytes, a third class of replay differences appears, or a frozen signature has to change.
  - wave 1:
    - T1 grammar, hash and trailer names (owner: contract writer, writes `cli/src/plan/{types,block,model,trailer}.ts`, their tests and formal folders only) — output: frozen signatures — check: `cd cli && bun test tests/unit/plan/contract.test.ts tests/unit/plan/trailer.test.ts` — stop_if: an existing block serialises to other bytes
  - wave 2:
    - T2 guard rules, and the old-shape reader removed (owner: guard writer, writes `cli/src/plan/guard.ts`, `guard.test.ts`, `contract-guard.test.ts`, `no-block.test.ts`, `cli/tests/formal/plan-guard/**` and `scripts/ci/test-plan-guard.sh` only) — output: R3, R4 and R6 hold in the guard — check: `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/plan/contract-guard.test.ts tests/unit/plan/no-block.test.ts` — stop_if: an existing plan at HEAD is refused
    - T3 lock, answer, may-deploy, the draft form of new, the ready set of next, and the merge of answers (owner: verbs writer, writes `cli/src/plan/{verbs,refuse,index,migrate,merge,select}.ts`, their tests and formal folders, `lock.test.ts` and `scripts/ci/test-plan-merge.sh` only) — output: R2 and R12 hold — check: `cd cli && bun test tests/unit/plan/verbs.test.ts tests/unit/plan/lock.test.ts tests/unit/plan/merge.test.ts tests/unit/plan/migrate.test.ts` — stop_if: `next` passes 40 tokens or a refusal passes 160 bytes
  - wave 3:
    - T4 end-to-end tests and the pinned replay classes (owner: verbs writer, writes `stop.test.ts`, `cli/tests/replay/**`, `scripts/ci/test-plan-consumer.sh` and `scripts/ci/bench-plan*.sh` only) — output: R5, R7, R8, R10 and R11 hold — check: `cd cli && bun tests/replay/plan-history.ts` — stop_if: a third class of differences appears
    - T5 skill texts on the new verbs (owner: docs writer, writes the plan texts of `skills/stages/**` only) — output: every text names verbs that exist, and tells authors to copy an acceptance command unchanged into a proof — check: `bash scripts/ci/validate-skills.sh` — stop_if: a text needs a verb that does not exist
  - wave 4:
    - T6 docs, mirror and shared rows (owner: Lead, writes the shared docs and rows only) — output: every phase check exits 0 — check: `cd cli && bun test` — stop_if: a check that passes at the base fails here
  - phase check: `cd cli && bun test tests/unit/plan/contract.test.ts` `bash scripts/ci/test-formal-pilot.sh` `cd cli && bun test tests/unit/plan/lock.test.ts` `cd cli && bun test tests/unit/plan/contract-guard.test.ts` `cd cli && bun test tests/unit/plan/stop.test.ts` `cd cli && bun test tests/unit/plan/no-block.test.ts` `cd cli && bun tests/replay/plan-history.ts` `cd cli && bun tests/replay/plan-history.ts --forward` `cd cli && bun run typecheck && bun test tests/unit/plan` `bash scripts/ci/test-plan-guard.sh` `bash scripts/ci/test-plan-consumer.sh` `cd cli && bun test tests/unit/plan/verbs.test.ts` `bash scripts/ci/test-behaviour-list.sh` `bash scripts/ci/test-formal-pilot.sh --check-report`

## Log
- 2026-12-25T12:17:33Z — contract — decision — TRM: medium: unit, formal and replay checks cover the plan paths; the base rc is not 0 because the test files of R1 to R6 and R11 and the --forward replay of R8 do not exist there, as intended
- 2026-12-25T16:38:03Z — contract/T1 — done — grammar, hash and trailer names; contract.test.ts and trailer.test.ts pass, every past block keeps its bytes (block surface of the replay: 0 differences)
- 2026-12-25T16:38:03Z — contract/T2 — done — guard rules on the joined tree: R3, R4 and R6 hold; the changed-path list of a close was always empty and is fixed; the base decision line and migrate read UTF-8 again, the Goal hash reads bytes; contract-guard, no-block and guard tests and test-plan-guard.sh pass
- 2026-12-25T16:38:04Z — contract/T3 — done — lock, answer, may-deploy, drafts, the ready set of next and the merge of answers; lock and verbs tests and test-plan-merge.sh pass
- 2026-12-25T16:38:04Z — contract/T4 — done — stop.test.ts and the R12 tests; 54 planted breaks are caught, a 55th showed a git flag without effect, now removed; the replay gives 254 differences in the two classes (224 no-block, 30 ready-set); --forward: 752 new-form plans, all refused by the baseline; test-plan-consumer.sh runs a contract from draft to closed; formal pilot 86 checks
- 2026-12-25T16:38:04Z — contract — decision — one zhrn build, two readings of a plan: the block and the Goal as bytes, the Log as UTF-8, so the answers of core-plan-model (its G1 to G3) stay
- 2026-12-25T16:38:04Z — contract — decision — lock, answer and may-deploy moved from a list of their own in verbs.ts into PLAN_VERBS and WRITING_VERBS of types.ts: values added after the freeze, no signature changed
- 2026-12-25T16:38:04Z — contract — decision — tests changed because a requirement changed the answer: a five-section plan is refused (R6, unsupported.test.ts), next lists ship beside build (R12, verbs.test.ts), a merge keeps a contract (T3, contract.test.ts)
- 2026-12-25T16:38:04Z — contract — decision — run as root, 6 write-permission tests fail, 4 of them in verbs.test.ts, so two proofs exit 1 as root and 0 as an unprivileged user; tests/unit there: 1408 pass, 1 fail (proof.test.ts, signal to zhrn, which fails at 8f0fc615 too)
- 2026-12-25T16:42:27Z — contract/T5 — done — the stage skills describe draft, lock, answers, may-deploy, the ready set and the refusal of plans without a block; every named verb was run in a throwaway repository
- 2026-12-25T16:42:27Z — contract/T6 — done — CONTRACT.md, WORKFLOW.md and its mirror, AGENTS.md, CHANGELOG.md; four recorded install answers changed with a reason each; CI runs the --forward replay
- 2026-12-25T16:42:27Z — contract — decision — restacked on core-plan-model and joined: the guard half (#469) and the verb half (#470) are cherry-picked here, so #468 is the one PR to review and merge
- 2026-12-25T16:42:37Z — contract — decision — cli/tests/formal/_lib/mutant.ts is in the installer domain of the proof policy, so the proof set gains its two checks byte for byte
- 2026-12-25T16:58:54Z — contract — decision — review of e9d52fd8 asked for changes: lock dropped a requirement line it could not read, and closed without its command; the guard refused a draft block over an old plan without phases, which the changelog and the skills tell people to write; both fixed with tests seen failing first, and the handoff text now says to keep the approved commit until the plan is closed
- 2026-12-25T17:15:30Z — contract — decision — second review of e98dd601: a requirement line without a bullet right under its key was still dropped, so the list is now read strictly: each line is an R<n> item or wraps one, with one acceptance part, and nothing outside it may look like a requirement; 400000 generated Goals drop no command; a draft over an old plan is refused when any phase, verdict, decision or blocked line would be lost; of 22 past Goals two would not lock today, one for a nested bullet and one for a prose line
- 2026-12-25T17:25:05Z — contract — decision — third review of 621d38b6: three more spellings could still lose a command, and one refusal of the second fix was lost; the rules are tightened, and lock now prints a proof line for every command it will demand, so a command it missed can be seen before the yes; correction: three of 22 past Goals would not lock today, the third for a leftover placeholder
- 2026-12-25T17:34:04Z — contract — decision — fourth review of 9273285d: the draft over an old plan keeps decision and blocked entries without a date too, and accepts Log lines added below one that ends the file; the two recorded answers that show the proof lines are recorded again, they are new in this branch

## Validation
- 2026-12-25T17:41:24Z — phase `contract` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `cd cli && bun test tests/unit/plan/contract.test.ts` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh` — exit 0
  - `cd cli && bun test tests/unit/plan/lock.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/contract-guard.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/stop.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/no-block.test.ts` — exit 0
  - `cd cli && bun tests/replay/plan-history.ts` — exit 0
  - `cd cli && bun tests/replay/plan-history.ts --forward` — exit 0
  - `cd cli && bun run typecheck && bun test tests/unit/plan` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-plan-consumer.sh` — exit 0
  - `cd cli && bun test tests/unit/plan/verbs.test.ts` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts` — exit 0
  - scope: on target — the run contract, its guard and verb halves, end-to-end tests, skill texts and docs
  - proof_classes: output, unit, integration, property, model
  - requirements: R1 to R12 met
  - rollback_point: e6f19978
  - requests: M1 minor cli/src/plan/contract.ts:11 lock refuses a Goal with <-> or a limit before an arrow as a leftover placeholder | M2 minor cli/src/plan/migrate.ts:149 a decision with a prefix (1., [x]) outside ## Log can be dropped when a draft block goes over an old plan | M3 minor cli/src/plan/migrate.ts:149 a line beside a nested decision cannot change in that commit | M4 minor cli/src/plan/contract.ts:11 no test fails without the space rule before >
  - proof_gaps: the 25 ms latency limit on the owner's Mac; a real deploy; the role of an answer is declared, not proven; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 214dda41dc205208d9359c6a2fc535c666ccb35a

## Current State and Next Action
- active_phase: contract
- lifecycle_status: in-progress
- blockers: none
- open_items: close the plan
- exact_next_action: zhrn plan close --plan run-contract
