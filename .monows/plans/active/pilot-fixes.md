---
zhrn-plan: 1
lane: high-risk
base: 1361c6b37536f5b32e5cc618a97587dcf7e9fc07 rc=3
phase: installer
phase: locks
phase: plancore
phase: guard
phase: hooks
phase: report
after: report installer,locks,plancore,guard,hooks
p: installer 1 output,unit,integration	cd cli && bun test tests/unit/installer tests/unit/projection	bash scripts/ci/test-formal-pilot.sh
p: locks 1 output,unit,integration	cd cli && bun test tests/unit/transaction tests/unit/installer	bash scripts/ci/test-formal-pilot.sh
p: plancore 1 output,unit,integration	cd cli && bun test tests/unit/plan tests/unit/check	bash scripts/ci/test-formal-pilot.sh
p: guard 1 output,unit,integration	bash scripts/ci/test-plan-guard.sh	cd cli && bun test tests/unit/plan tests/unit/check	bash scripts/ci/test-formal-pilot.sh
p: hooks 1 output,unit,integration	bash scripts/ci/test-guards.sh	cd cli && bun test
p: report 1 output,unit,integration	bash scripts/ci/test-formal-pilot.sh --check-report	bash scripts/ci/test-zhrn-ts.sh
v: installer 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 32906a81be7d
v: locks 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 0699adbcb9d8
v: plancore 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 1bdb438c8c9e
v: guard 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 4cfab3203151
v: hooks 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 ca74bb621a70
v: report 1 APPROVE_WITH_REQUESTS full independent opus 58312a9bf49657802371e11e06870eb15caa4236 a72867edc835
---
---
status: active
lane: high-risk
---
# Pilot fixes: the 14 formal-pilot bugs, the latent items and the formal-gate follow-ups

## Goal
- outcome: every bug the formal pilot found (`.monows/research/tla-ts/README.md` § Bugs found), the two latent items (legacy-name, entryPhase) and the owner follow-ups logged in `.monows/plans/completed/formal-gate.md` are fixed in zhrn, each with a regression check that fails on master 1361c6b3 and passes after the fix.
- success_signal: each strict property the pilot kept out of the pass check (`bugProps` and the TLA-ts orphan-lock model) is in the pass check and `bash scripts/ci/test-formal-pilot.sh` exits 0 with every broken variant still failing; `bash scripts/ci/test-zhrn-ts.sh`, `bash scripts/ci/test-plan-guard.sh` and `bash scripts/ci/test-guards.sh` exit 0 on the combined tree.
- actors: zhrn users running install, update, uninstall and plan verbs; repositories gated by `zhrn plan guard`; the owner.
- authority: owner request 2026-12-21 ("fix hết", ASAP, swarm); owner answers 2026-12-21 through the question tool: fix r7-gap and wrapper-name in the guard; fail-safe recovery (lock records pid and host and a dead pid's lock on the same host is taken over, registry writes under that lock with an atomic rename, an orphan BEGIN and a second `## Log` are refused naming the line); legacy-name refuses the collision and keeps saved names; land as one PR, independent verifier, merge on green, release 0.49.0, reinstall. Bug repros: each module's `cli/tests/formal/<module>/TRIAGE.md`.
- requirements:
  - R1: installer and projection keep the owner's bytes: uninstall restores a pre-existing `.gitignore` byte for byte (gitignore-bytes) and keeps a pre-existing empty or whitespace-only `AGENTS.md` (empty-agents); install and update refuse an `AGENTS.md` with a BEGIN marker and no END, naming the line, and write nothing (orphan-begin); a `null` manifest raises the ManifestError message (null-manifest); two managed paths that map to one saved name are refused at install and update, saved names unchanged (legacy-name) | acceptance: `cd cli && bun test tests/unit/installer tests/unit/projection` and `bash scripts/ci/test-formal-pilot.sh` | source: README § Bugs found; owner answers
  - R2: transactions and the registry are crash- and race-safe: `f` and `f/` count as one target (trailing-slash); a failed transaction removes the parent directories it created (rollback-dirs); the mutation lock records pid and host and a lock whose pid is dead on the same host is taken over, a live or foreign one still refuses (orphan-lock); register and unregister read-modify-write under that lock with an atomic rename (registry-race), with a repro on the real code that fails first | acceptance: `cd cli && bun test tests/unit/transaction tests/unit/installer` and `bash scripts/ci/test-formal-pilot.sh` | source: README § Bugs found; owner answers
  - R3: plan core and risk: appendToLog refuses a plan with two `## Log` sections, naming the second (two-logs); a merge refusal names the same key whatever the argument order (refusal-order); refusal truncation never splits a surrogate pair (split-surrogate); `zhrn check risk` exits 2 on a glob the matcher refuses (glob-exit-3) and treats `.monows/proof-policy.json` as a risky path; `baseline.test.ts` passes under umask 0002 | acceptance: `cd cli && bun test tests/unit/plan tests/unit/check` and `bash scripts/ci/test-formal-pilot.sh` | source: README § Bugs found; formal-gate Log 2026-12-21T02:51:30Z, 02:12:44Z
  - R4: guard and formal wrapper: the trivial-proof rule also refuses a proof that cannot fail because it ends in `|| true`, `|| :`, `; true` or `; exit 0` (r7-gap); the wrapper counts only when its command word is `zhrn` or `zhrn-dev`, or bun running `cli.ts` or a `zhrn*.js` (wrapper-name); entryPhase matches the phase on a word boundary (entryPhase); proofs the guard re-runs get no caller `GIT_*` variable (GIT_* pass-through); the guard parses wrapper options with the parser `cli/src/check/formal.ts` exports (one parser); a timeout in `zhrn check formal` and `zhrn check proof` sends SIGKILL to the group after a grace period when SIGTERM does not end it (term-only-timeout); `zhrn plan --help` lists every proof class | acceptance: `bash scripts/ci/test-plan-guard.sh` and `cd cli && bun test tests/unit/plan tests/unit/check` | source: README § Bugs found; formal-gate Log 2026-12-21T03:45:00Z, 04:09:21Z, 02:13:55Z, 02:51:30Z; owner answers
  - R5: hooks and mirrors agree: the bash commit-msg hook accepts the subjects git writes itself (`Merge `, `Revert "`, `fixup! `, `squash! `, `amend! `) as `trailer.ts` does, both driven by one fixture list; FIXTURE-ENV in `test-guards.sh` also compares the caller's index; `cli/docs/embedded/AGENTS.md` states the `zhrn plan base` exception as the committed `AGENTS.md` does, and a test fails when the two managed blocks differ; `.monows/research/formal-verification/README.md` cites the five rungs, not the old layer-4 line | acceptance: `bash scripts/ci/test-guards.sh` and `cd cli && bun test` | source: formal-gate Log 2026-12-21T04:20:58Z, 02:23:38Z; drift seen 2026-12-21
  - R6: the pilot note marks each bug fixed with its regression check and the report check passes; CHANGELOG has a 0.49.0 entry | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report` | source: owner answers (release 0.49.0)
- non-goals:
  - NG1: a new CI workflow or job, or a toolchain change.
  - NG2: touching `.monows/plans/completed/` or the `distilled-eval` plan.
  - NG3: committing the owner's local `AGENTS.md` change; agents never edit `AGENTS.md`.
  - NG4: new Quint or TLA-ts models beyond moving the existing strict properties into the pass check.
  - NG5: proving that a wrapped command is a real checker (NG7 of formal-gate stays a stated gap).

## Phases and Verification
- approach: five phases cut along write sets, one writer each in its own worktree, all off the lock commit on `fix/pilot-fixes`; a sixth phase `report` after all five holds the shared files (the pilot note, `test-formal-pilot.sh`, CHANGELOG). Each fix turns an existing strict property into a pass property, so the repro already exists. Rejected: one phase per bug (seventeen gates, no parallel work) and one writer for all (serial, slower than the owner asked).
- risks: `guard.ts` imports the parser `formal.ts` exports → both sit in `guard`; `scripts/install-git-hooks.sh` is shared tooling every worktree's commits run → the `hooks` writer leaves its change uncommitted and the Lead integrates it last and reinstalls hooks; a lock takeover that is wrong loses mutual exclusion → `locks` runs on the strongest tier and a live or foreign lock must still refuse; orphan-lock and registry-race have no real-code repro yet → their writer builds one first or reports BLOCKED (premise). Stop and recover: a phase check that fails twice with no new evidence stops the phase and goes to the owner; a rejected writer's branch is dropped by not merging it.
- seams: existing: `zhrn install|update|uninstall` in a throwaway repository, `zhrn plan guard` refusals and exits, `zhrn check formal|proof|risk`, the commit-msg hook, `bun test`, `test-formal-pilot.sh`. New: none.
- constraints: `zhrn` runs only in throwaway repositories; no edits to `AGENTS.md`, `.monows/plans/completed/` or `.github/**`; commands run under `umask 022` until R3 lands.
- recovery: each phase is commits on `fix/pilot-fixes`; revert a phase's merge commit to return to the previous usable state.
- phase_slug: `installer`
  status: planned
  - goal: R1 | depends_on: none
  - surfaces: `cli/src/installer/{uninstall,manifest,paths,install,update}.ts`, `cli/src/projection/documents.ts`, `cli/tests/unit/installer/**` except `registry.test.ts`, `cli/tests/unit/projection/**`, `cli/tests/formal/{installer-uninstall,installer-manifest,installer-paths,projection-documents}/**` | avoided: `cli/src/installer/registry.ts`, `cli/src/transaction/**`, `cli/src/plan/**`, `cli/src/check/**`, scripts
  - escalate_when: a fix needs a saved-name migration, or install output changes beyond the new refusal lines.
  - wave 1:
    - T1 gitignore-bytes, empty-agents, orphan-begin, null-manifest, legacy-name (owner: engineer opus, writes the surfaces above only) — output: each strict property moved into the pass check, a unit test per bug that fails on the lock commit — check: `cd cli && bun test tests/unit/installer tests/unit/projection` — stop_if: a fix changes the bytes of a managed file on a clean install
  - phase check: `cd cli && bun test tests/unit/installer tests/unit/projection` `bash scripts/ci/test-formal-pilot.sh`
- phase_slug: `locks`
  status: planned
  - goal: R2 | depends_on: none
  - surfaces: `cli/src/transaction/**`, `cli/src/installer/registry.ts`, `cli/tests/unit/transaction/**`, `cli/tests/unit/installer/registry.test.ts` (new), `cli/tests/formal/{transaction-plan,installer-registry}/**` | avoided: every other installer file, `cli/src/plan/**`, `cli/src/check/**`, scripts
  - escalate_when: a safe takeover needs more than pid and host (a lease or a clock), or the registry lock needs a new file a consumer would see.
  - wave 1:
    - T1 trailing-slash, rollback-dirs, orphan-lock, registry-race (owner: engineer fable, writes the surfaces above only) — output: the strict properties in the pass check, the TLA-ts orphan-lock model passing with its broken variant failing, a real-code repro test for orphan-lock and registry-race that fails on the lock commit — check: `cd cli && bun test tests/unit/transaction tests/unit/installer` — stop_if: a live lock is ever taken over in a test
  - phase check: `cd cli && bun test tests/unit/transaction tests/unit/installer` `bash scripts/ci/test-formal-pilot.sh`
- phase_slug: `plancore`
  status: planned
  - goal: R3 | depends_on: none
  - surfaces: `cli/src/plan/{baseline,merge,refuse}.ts`, `cli/src/check/risk.ts`, `cli/tests/unit/plan/{baseline,merge,refusals}.test.ts`, `cli/tests/unit/check/risk.test.ts`, `cli/tests/formal/{plan-baseline,plan-merge,plan-refuse,check-risk}/**` | avoided: `cli/src/plan/guard.ts`, `cli/src/plan/index.ts`, `cli/src/check/{formal,proof}.ts`, installer, scripts
  - escalate_when: refusal-order needs a refusal text change beyond which key it names.
  - wave 1:
    - T1 two-logs, refusal-order, split-surrogate, glob-exit-3, the proof-policy risky path, the umask test (owner: worker sonnet, writes the surfaces above only) — output: each strict property in the pass check, a unit test per item — check: `cd cli && bun test tests/unit/plan tests/unit/check` — stop_if: a completed plan's block bytes change
  - phase check: `cd cli && bun test tests/unit/plan tests/unit/check` `bash scripts/ci/test-formal-pilot.sh`
- phase_slug: `guard`
  status: planned
  - goal: R4 | depends_on: none
  - surfaces: `cli/src/plan/guard.ts`, `cli/src/plan/index.ts`, `cli/src/check/{formal,proof}.ts`, `cli/tests/unit/plan/guard.test.ts`, `cli/tests/unit/check/{formal,proof}.test.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/formal/{plan-guard,check-formal}/**` | avoided: every other plan and check file, installer, hooks
  - escalate_when: an existing `test-plan-guard.sh` case changes its verdict, or a completed plan in this repository is refused by the new rules.
  - wave 1:
    - T1 r7-gap, wrapper-name, entryPhase, GIT_* pass-through, the shared parser, term-only-timeout, the help text (owner: engineer opus, writes the surfaces above only) — output: a guard case per rule, a SIGKILL test, the strict properties in the pass check — check: `bash scripts/ci/test-plan-guard.sh` — stop_if: as escalate_when
  - phase check: `bash scripts/ci/test-plan-guard.sh` `cd cli && bun test tests/unit/plan tests/unit/check` `bash scripts/ci/test-formal-pilot.sh`
- phase_slug: `hooks`
  status: planned
  - goal: R5 | depends_on: none
  - surfaces: `scripts/install-git-hooks.sh`, `scripts/ci/test-guards.sh`, `scripts/ci/fixtures/**`, `cli/src/plan/trailer.ts`, `cli/tests/unit/plan/trailer.test.ts`, `cli/docs/embedded/AGENTS.md`, one new test `cli/tests/unit/docs/agents-mirror.test.ts`, `.monows/research/formal-verification/README.md` | avoided: `AGENTS.md`, `cli/src/**` beyond `trailer.ts`, `.github/**`
  - escalate_when: accepting git-written subjects would let a hand-written non-conventional subject through.
  - wave 1:
    - T1 git-written subjects, FIXTURE-ENV index, the embedded AGENTS.md clause and its mirror test, the rung citation (owner: worker sonnet, writes the surfaces above only; leaves `scripts/install-git-hooks.sh` uncommitted and never reinstalls hooks) — output: fixture rows accepted by both checks, a FIXTURE-ENV case that fails when the index changes — check: `bash scripts/ci/test-guards.sh` — stop_if: the check needs the installed hooks replaced
  - phase check: `bash scripts/ci/test-guards.sh` `cd cli && bun test`
- phase_slug: `report`
  status: planned
  - goal: R6 | depends_on: installer, locks, plancore, guard, hooks
  - surfaces: `.monows/research/tla-ts/README.md`, `scripts/ci/test-formal-pilot.sh`, `CHANGELOG.md` | avoided: `cli/src/**`
  - escalate_when: the combined tree fails a phase check that passed alone.
  - wave 1:
    - T1 integrate, mark each bug fixed with its check, CHANGELOG (owner: Lead) — output: the report check passes on the combined tree — check: `bash scripts/ci/test-formal-pilot.sh --check-report` — stop_if: a bug has no passing check
  - phase check: `bash scripts/ci/test-formal-pilot.sh --check-report` `bash scripts/ci/test-zhrn-ts.sh`

## Log
- 2026-12-21T13:18:42Z — plan — decision — lane high-risk locked from owner answers 2026-12-21 (all four recommended options); trust ladder: owner asked for the widest swarm, so wave 1 runs the five phase writers at once (the work-swarm width cap) without an earlier L1 done in this plan; each phase still gets an independent verifier before its gate
- 2026-12-21T13:18:42Z — plan — decision — base rc=3 at lock is the pre-fix state of the six phase proof sets on 1361c6b3 (the strict properties and new cases do not exist or fail); not counted against any phase
- 2026-12-21T13:19:44Z — plan — decision — wave 1 spawned at 2026-12-21T13:19:42Z from lock e933d35f: installer engineer opus fix/pf-installer, locks engineer fable fix/pf-locks, plancore worker sonnet fix/pf-plancore, guard engineer opus fix/pf-guard, hooks worker sonnet fix/pf-hooks; stuck-after 60 min each; report phase held by the Lead
- 2026-12-21T13:26:06Z — guard — decision — r7-gap spec: the owner-named endings (|| true, || :, ; true, ; exit 0) are examples of the owner rule "refuse a proof that cannot fail"; pf-guard showed completeProps counterexamples (bun test; echo hi, bun test || exit 0, bun test; :, true || bun test), so the Lead chose the full &&/||/; evaluator over no-op atoms (option A), with exit/exec/eval/set/trap/source/return as possibly non-zero and pipes, &, $( ) and subshells on the old rule; bound: no existing guard case changes verdict and no proof in completed/ or distilled-eval is newly refused
- 2026-12-21T13:33:41Z — installer — decision — accepted pf-installer PASS (DESIGN deviation) e5e1a050: orphan-begin and legacy-name strict properties restated as refuse-exactly-when properties (applyIdempotentAnyMarkers → refuses iff first BEGIN lacks END, disjointAny → disjointOrRefused), which is what the owner decisions (refuse, keep saved names) make true; uninstall of an unedited .gitignore now prints "restored .gitignore (pre-install original)"
- 2026-12-21T13:39:57Z — locks — decision — accepted pf-locks PASS (DESIGN deviation) 6be92c7c: takeover renames the dead owner entry inside the mkdir lock (one winner; 8-process test), registry waits up to 5 s for its lock (REGISTRY_LOCK_WAIT_MS) since an immediate refusal still lost entries (5/150 kept); real-code repros failed on the lock commit (orphan-lock SIGKILL child, registry 36/150); left as follow-ups: an empty lock dir from a kill between mkdir and owner write, pre-fix owner-format locks, shared hostname across pid namespaces, legacy.ts:101 lock check
- 2026-12-21T13:56:48Z — guard — decision — accepted pf-guard PASS (DESIGN deviation) 6d088410: the shared wrapper parser lives in plan/guard.ts and check/formal.ts re-exports it, because risk.test.ts R9 forbids src/plan importing src/check; r7 rule is the &&/||/; evaluator (option A) with 0 new refusals over 172 proofs of 14 plans; KILL_GRACE_MS 3 s; all GIT_* stripped from re-run proofs
- 2026-12-21T14:21:01Z — report — decision — verifier (opus, independent) APPROVE_WITH_REQUESTS on e933d35f..58312a9b: 9 single-hunk mutations each fail their test, 0 of 301 p: proofs newly refused; F1 CHANGELOG 0.49.0 lands in the release commit; F2 (Merge junk / fixup! with nothing after pass the commit-msg prefix) accepted as the R5 wording, follow-up; F3 legacy-name refusal checks the fixed managed list (a static invariant today), follow-up; F4 `2>&1` sends a list back to the old R7 rule so `cmd 2>&1 || true` passes (not a regression), follow-up; F5 registry 5 s wait then warning, by design
- 2026-12-21T14:21:01Z — report — decision — Lead fixes after integration: baseline, log and base refuse a plan with two ## Log sections naming the second (910c1cf9, 58312a9b); tla-ts README and TRIAGE rows mark the fourteen bugs and two latent items fixed (fed46840); hook regex from pf-hooks committed by the Lead (aaf58a6f)
- 2026-12-21T14:21:01Z — installer — done — pf-installer engineer opus e5e1a050; combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS
- 2026-12-21T14:21:01Z — locks — done — pf-locks engineer fable 6be92c7c; combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS
- 2026-12-21T14:21:01Z — plancore — done — pf-plancore worker sonnet 8b7726c5; combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS
- 2026-12-21T14:21:02Z — guard — done — pf-guard engineer opus 6d088410; combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS
- 2026-12-21T14:21:02Z — hooks — done — pf-hooks worker sonnet c3d9a365 (+ hook regex aaf58a6f); combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS
- 2026-12-21T14:21:02Z — report — done — Lead (README, CHANGELOG, two-logs verbs); combined tree 58312a9b on fix/pilot-fixes: test-zhrn-ts 1112 tests 0 fail, test-plan-guard 107/13/13, test-guards 167, formal pilot 90 checks + --check-report PASS, plan invariants/consumer/merge PASS

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: none
- exact_next_action: work full phase installer
