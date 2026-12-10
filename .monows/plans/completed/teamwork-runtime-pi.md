---
zhrn-plan: 1
lane: high-risk
base: db54a22853f0fef3bacbd95a6991310d09e9d222 rc=127
phase: runtime
phase: exercise
after: exercise runtime
p: runtime 1 output,unit,integration	cd cli && bun test tests/unit/teamwork/runtime.test.ts	cd cli && bun test tests/unit/teamwork/pi.test.ts	cd cli && bun test tests/unit/plan/guard.test.ts && bash scripts/ci/test-agent-models.sh	grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh
p: exercise 1 output,unit,integration	cd cli && bun test tests/unit/teamwork/conformance.test.ts	cd cli && bun run src/cli.ts teamwork conformance --runtime mock	bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
p: runtime 2 output,unit,integration	cd cli && bun test tests/unit/teamwork/runtime.test.ts	cd cli && bun test tests/unit/teamwork/pi.test.ts	(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh	grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh
v: runtime 1 APPROVE_WITH_REQUESTS full independent claude-opus-5-5 8f4f63a6454adf4b90fd6e1162acc77a141cebc4 b0521ee46cd4
v: exercise 1 APPROVE_WITH_REQUESTS full independent claude-opus-5-5 8f4f63a6454adf4b90fd6e1162acc77a141cebc4 e4b9c312fd3e
close: 22d4fe37d8314b5dbc4ba9ad6777ca65813c7a58
---
---
status: completed
lane: high-risk
---
# Decouple teamwork runtimes and add a pi-mono adapter

## Goal
- outcome: teamwork no longer depends on Claude Code as its only control plane: a runtime-neutral adapter contract exists, a pi-mono RPC adapter implements it, the conformance exercise proves the adapter lifecycle without a model credential, and judge identity is decoupled from one provider's raw model ids
- success_signal: `cd cli && bun test tests/unit/teamwork` passes, `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` exits 0, `bash scripts/ci/test-agent-models.sh` passes with logical judge profiles, and the teamwork playbook names runtime adapter operations rather than Claude-only primitives as its core contract
- actors: the owner (therealtinhtute); coding agents running teamwork programs; future harness adapters (pi-mono first, Claude compatibility preserved)
- authority: owner instruction 2026-12-09 in PR #408 follow-up ("Skill issues let do it"), clarified by Mina as skipping an issue and implementing now on a stacked branch; pi-mono RPC documentation (`pi --mode rpc`, `prompt`, `steer`, `follow_up`, `abort`, `get_state`, sessions); zhrn AGENTS.md harness rules
- requirements:
  - R1: a `TeamworkRuntime` TypeScript contract isolates spawn, prompt/steer/follow-up, inspect, stop, pickup, and conformance operations from any one coding harness | acceptance: `cd cli && bun test tests/unit/teamwork/runtime.test.ts` | source: owner 2026-12-09
  - R2: a pi-mono adapter implements the contract against Pi's JSONL RPC process protocol and resumable session ids without requiring a live model credential in tests | acceptance: `cd cli && bun test tests/unit/teamwork/pi.test.ts` | source: owner 2026-12-09, pi-mono RPC docs
  - R3: a runtime-conformance exercise exercises spawn, steering, inspection, stop, pickup, and first post-pickup turn through a deterministic mock and through the Pi protocol fixture | acceptance: `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` | source: owner 2026-12-09
  - R4: `models.json` supports logical judge profiles independent of provider-specific raw model ids while keeping existing `opus`/`fable` verdict compatibility | acceptance: `(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh` | source: owner 2026-12-09
  - R5: teamwork documentation describes the core coordinator/Supervisor contract in runtime-neutral operations and names Claude and pi-mono as adapters, without removing the existing Claude operational detail | acceptance: `grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh` | source: owner 2026-12-09
  - R6: the ordinary TypeScript and skill gates pass on the final tree | acceptance: `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` | source: AGENTS.md Gate Commands
- non-goals:
  - NG1: no merge of this branch or of PR #408
  - NG2: no deletion of Claude support or of the existing Claude exercise harness
  - NG3: no live model-backed pi-mono program in this phase; protocol conformance must not depend on credentials
  - NG4: no rewrite of the zhrn plan state machine beyond judge-profile decoding
  - NG5: no claim that Pi's project trust is a sandbox

## Phases and Verification
- approach: two phases on branch `plan/teamwork-runtime-pi`, stacked on `plan/swarm-teamwork-upstream-sync`. `runtime` adds the adapter contract, Pi JSONL RPC client, mock runtime, logical judge profiles, and runtime-neutral documentation. `exercise` adds the reusable conformance runner and CLI surface, then runs the ordinary gates. Rejected: a tmux-scraping adapter, because Pi already exposes structured RPC and terminal scraping would make lifecycle evidence brittle.
- constraints: never edit `plan/swarm-teamwork-upstream-sync` after branching; never merge; no `--no-verify` or force push; keep `.monows/plans/completed/` immutable; scripts/ci changes are always-review surfaces; do not write credentials; do not vendor pi-mono
- risks: Pi RPC process lifetime cannot be reattached through stdin/stdout after the parent exits → the adapter treats Pi sessions as resumable and exposes host-runtime semantics explicitly; Pi has no native worktree isolation → the adapter contract requires explicit cwd/worktree setup by the controller; logical judge profiles could weaken provenance → the profile records runtime and tier while the verdict records the logical profile id
- recovery: revert this branch's commits; PR #408 remains the Claude-only baseline because this branch is stacked and separate
- seams: exported TypeScript types/functions under `cli/src/teamwork/`; `runTeamworkConformance`; `zhrn teamwork conformance`; `models.json` decoding in `scripts/ci/test-agent-models.sh` and `cli/src/plan/guard.ts`; docs in `skills/poteto/playbooks/teamwork.md`
- phase_slug: `runtime`
  status: checked
  - goal: R1, R2, R4, R5 | depends_on: none
  - surfaces: `cli/src/teamwork/`, `cli/tests/unit/teamwork/`, `cli/src/plan/guard.ts`, `cli/tests/unit/plan/guard.test.ts`, `models.json`, `scripts/ci/test-agent-models.sh`, `skills/poteto/playbooks/teamwork.md` | avoided: `.monows/plans/completed/`, `cli/src/installer/**`, the old throwaway Claude harness
  - escalate_when: Pi RPC framing or session-id behavior documented upstream cannot support the adapter without a persistent daemon; or judge-profile compatibility requires a zhrn block format migration
  - wave 1:
    - T1 runtime contract and mock: define `TeamworkRuntime`, handles, message kinds, inspection states, and a deterministic mock runtime (owner: engineer, writes `cli/src/teamwork/` and `cli/tests/unit/teamwork/runtime.test.ts` only) — output: the contract and unit tests — check: `cd cli && bun test tests/unit/teamwork/runtime.test.ts` — stop_if: the interface needs hidden global state rather than explicit handles
    - T2 pi adapter: implement the Pi JSONL RPC process adapter with spawn, prompt/steer/follow-up, inspect, stop, and pickup-by-session-id using a protocol fixture rather than credentials (owner: engineer, writes `cli/src/teamwork/pi.ts`, `cli/tests/unit/teamwork/pi.test.ts`, and test fixtures under `cli/tests/` only) — output: adapter and protocol tests — check: `cd cli && bun test tests/unit/teamwork/pi.test.ts` — stop_if: escalate_when
  - wave 2:
    - T3 judge profiles: extend `models.json` with logical judge profiles, teach the guard/test script to accept them while preserving existing family-prefix compatibility, and update validation docs (owner: engineer, writes `models.json`, `cli/src/plan/guard.ts`, `cli/tests/unit/plan/guard.test.ts`, `scripts/ci/test-agent-models.sh`, `skills/stages/check/references/check-validation.md` only) — output: profile decoding and tests — check: `(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh` — stop_if: escalate_when
    - T4 runtime-neutral teamwork docs: describe the adapter operations as the core teamwork contract, keep Claude as one implementation, and add pi-mono semantics and non-sandbox warning (owner: worker, writes `skills/poteto/playbooks/teamwork.md` only) — output: updated playbook — check: `grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh` — stop_if: the rewrite removes needed Claude recovery detail instead of moving it under an adapter note
  - phase check: `cd cli && bun test tests/unit/teamwork/runtime.test.ts` `cd cli && bun test tests/unit/teamwork/pi.test.ts` `(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh` `grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh`
- phase_slug: `exercise`
  status: checked
  - goal: R3, R6 | depends_on: runtime
  - surfaces: `cli/src/teamwork/conformance.ts`, `cli/src/cli.ts`, `cli/src/cli-installer.ts` or the smallest CLI dispatch surface, `cli/tests/unit/teamwork/conformance.test.ts`, ordinary CI outputs | avoided: credentials, vendor directories, `.monows/plans/completed/`
  - escalate_when: adding `zhrn teamwork conformance` would require loading the installer in hooks or regress plan-command latency; or the conformance cannot run both mock and Pi fixture without external services
  - wave 1:
    - T1 conformance runner: implement reusable evidence steps for spawn, steering, inspection, stop, pickup, and first post-pickup turn, plus unit tests (owner: engineer, writes `cli/src/teamwork/conformance.ts` and `cli/tests/unit/teamwork/conformance.test.ts` only) — output: runner and tests — check: `cd cli && bun test tests/unit/teamwork/conformance.test.ts` — stop_if: evidence ordering depends on wall-clock sleeps rather than deterministic mock/protocol events
    - T2 CLI surface: add `zhrn teamwork conformance --runtime mock` and `--runtime pi --pi-bin <path>` without slowing `zhrn plan` dispatch (owner: engineer, writes `cli/src/cli.ts`, `cli/src/teamwork/cli.ts`, and CLI tests only) — output: command exits nonzero on failed conformance and prints JSON evidence — check: `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` — stop_if: escalate_when
  - wave 2:
    - T3 final gates (owner: test-runner, writes nothing) — output: failures only — check: `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` — stop_if: a pre-existing failure outside this branch's surfaces appears; report it rather than fixing unrelated code
  - phase check: `cd cli && bun test tests/unit/teamwork/conformance.test.ts` `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh`

## Log


- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 cd cli && bun test tests/unit/teamwork/runtime.test.ts rc=1

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 cd cli && bun test tests/unit/teamwork/pi.test.ts rc=1

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 (cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh rc=0

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh rc=1


- 2026-12-09T04:11:35Z — exercise — decision — owner instruction is to implement now rather than wait for the unavailable Claude/opus gate, so exercise implementation proceeds with runtime locally proof-green but not independently gated; this is a process deviation recorded explicitly, not a gate verdict




- 2026-12-09T07:56:54Z — exercise — decision — first independent pass at ccc3f5580effceecbf45d142268e722b783adeaf (two opus verifier sub-agents, claude-opus-5-5): runtime REQUEST_CHANGES — blocking: a second spawn of a live Pi session orphaned the first child, and spawn after stop left the session wedged (stopped, pickup refused as still running); major: judge-profile provenance and missing failure-path tests; exercise APPROVE_WITH_REQUESTS — major: the first post-pickup turn was recorded as fixed text rather than observed, and cli.test.ts wrote temp dirs into cli/; not gated, fixes follow
- 2026-12-09T07:56:54Z — exercise — decision — judge-profile provenance stays open for the owner: `judge_model: capable` names no concrete model, the plan's mitigation (the profile records runtime and tier) went stale when 446a96e removed `runtime`, and check-risk.md § Judge still says judge_model names the model the judge ran on; recording the concrete model, binding profiles to a model allowlist, or rewording check-risk.md are materially different policies on always-review paths, so this session changes none of them and gates with the legacy `claude-opus-5-5` from the range-base judges; also deferred as follow-ups: Pi extension_ui_request dialogs are ignored, stdin backpressure and an unbounded stdout buffer, and the ~3 s shutdown grace before SIGKILL
- 2026-12-09T08:12:43Z — exercise — decision — post-close delta recorded: after the gates at 8f4f63a6454adf4b90fd6e1162acc77a141cebc4 and close at 22d4fe3, a parallel actor pushed f6e95187c523bfb758c241683b4aa23eee0cd976 (conformance waits for steering persistence, merged at 3110359aebbab221b9a3231882b423b282519238), touching only cli/src/teamwork/conformance.ts and its test; the same independent exercise judge (claude-opus-5-5) reviewed the delta at 3110359 as APPROVE_WITH_REQUESTS with the three p: exercise 1 proofs rc=0 (6 conformance tests, mock turns 1 -> 3, 522 Bun tests, 22 skills, 62 skill-script tests): it resolves exercise request (1) (baseline after steering, +1 after pickup), polling an observed turn count with a deadline does not breach the no-wall-clock-ordering stop_if, and no committed Validation, v: or close line changed; open minors: a steer disposition 'handled' (real Pi: an input handler consumed it) skips the steering turn check yet is undefined in TeamworkSendResult; a runtime that persists the refused send-after-stop and drops the pickup prompt still passes; the first post-pickup evidence prints initial rather than post-steering turns; real Pi idle-steer persistence stays unconfirmed; the v: exercise line still binds 8f4f63a, not this delta
- 2026-12-09T08:37:27Z — exercise — decision — owner answers on the open items: the post-close delta f6e9518 and the delta minors move to the follow-up plan `teamwork-judge-provenance` on this branch (zhrn plan refuses a line after close); runtime request (1) provenance follows check-risk.md § Judge: judge_model names the model the judge ran on and a runtime-neutral profile goes in an optional judge_profile:, implemented there
- 2026-12-10T14:16:19Z — exercise — decision — absorb: guard cli/src/teamwork/conformance.ts

## Validation

- 2026-12-09T08:02:41Z — phase `runtime` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `cd cli && bun test tests/unit/teamwork/runtime.test.ts` — rc=0 — 1 pass
  - `cd cli && bun test tests/unit/teamwork/pi.test.ts` — rc=0 — 9 pass (spawn/steer/inspect/stop/pickup, live and stopped respawn refused, bad session id, running state, success:false, timeout, child exit, missing executable)
  - `(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh` — rc=0 — 70 pass; agent models OK (6 agents)
  - `grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh` — rc=0 — 22 skills valid
  - scope: on target for R1/R2/R4/R5; check-validation.md is in T3's write set but not the phase surfaces line, and runtime files also changed during exercise (446a96e, the Devin review fixes, 8c227ef) — all judged here at the same head
  - proof_classes: output, unit, integration
  - requirements: R1 met (explicit handles, no hidden global state, mock refuses a second spawn) | R2 met (Pi JSONL RPC framing, id matching, launch/timeout/exit errors, session-id pickup with restored-entry check, spawn refuses live or stopped sessions, session ids validated; checked against the bundled Pi 1.8.0 rpc docs; no credential) | R4 met for compatibility (legacy opus/fable expansion unchanged, profile ids exact, a profile repeating a judges family is dropped and rejected by test-agent-models.sh); provenance open, request (1) | R5 met (TeamworkRuntime operations are the core contract, Claude detail kept term-for-term, pi-mono session/worktree semantics and the not-a-sandbox line kept)
  - rollback_point: d82145075d05243120f26f00985d05c6820aad8c
  - requests: first pass at ccc3f55 was REQUEST_CHANGES — (a) blocking, fixed at 8c227ef — a second spawn of a live Pi session orphaned the first child; (b) blocking, fixed at 8c227ef — spawn after stop wedged the session; (c) major, fixed at 8c227ef — success:false, timeout, child exit and running-state tests; remaining: (1) major, open for the owner before merge — `judge_model: capable` names no concrete model and check-risk.md § Judge still says judge_model names the model the judge ran on; the owner picks a policy or judgeProfiles comes out of models.json; (2) minor, open — `turns` is optional in TeamworkInspection but required by conformance; (3) minor, open — a fresh PiTeamworkRuntime can resume an on-disk session through spawn; (4) minor, open — the turn check assumes Pi persists a steer sent to an idle agent (unconfirmed upstream); (5) minor, open — stdout framing tests (split chunk, CRLF, U+2028) and a range-base judgeProfiles plan-guard test; (6) minor, open — inspect reads the whole get_entries history; (7) minor, follow-up — Pi extension_ui_request dialogs, stdin backpressure and the unbounded stdout buffer, the ~3 s shutdown grace; (8) minor, open — check-validation.md missing from the phase surfaces line
  - judge: independent
  - judge_model: claude-opus-5-5
  - judged_sha: 8f4f63a6454adf4b90fd6e1162acc77a141cebc4

- 2026-12-09T08:02:41Z — phase `exercise` — verdict: APPROVE_WITH_REQUESTS — mode: full
  - `cd cli && bun test tests/unit/teamwork/conformance.test.ts` — rc=0 — 4 pass (mock, Pi fixture, a pickup that drops its prompt fails, a non-refusal send error fails)
  - `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` — rc=0 — ok:true; 8 steps; first post-pickup turn: persisted turns 1 -> 3
  - `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` — rc=0 — typecheck, 519 pass 1 skip 0 fail, package deterministic; 22 skills valid; 62 passed 0 failed
  - scope: on target for R3/R6; the exercise phase also touched runtime surfaces, covered by the runtime verdict at the same head; no live model-backed Pi program (NG3) — the conformance runs against the mock and the Pi protocol fixture, and the judge ran the fixture through the CLI 20 times per runtime with identical evidence
  - proof_classes: output, unit, integration
  - requirements: R3 met (spawn, steering, inspection, stop, explicit-refusal send-after-stop, pickup and an observed first post-pickup turn, deterministic for mock and the Pi fixture, rc=1 with JSON evidence on failure, no sleeps or credentials; zhrn plan dispatch keeps its fast path) | R6 met (proof 3)
  - rollback_point: d82145075d05243120f26f00985d05c6820aad8c
  - requests: first pass at ccc3f55 was APPROVE_WITH_REQUESTS — (a) major, fixed at 8c227ef — the first post-pickup turn was fixed text, now observed through persisted turns; (b) major, fixed at 8c227ef — cli.test.ts wrote temp dirs into cli/; (c) minor, fixed at 8c227ef — send-after-stop counts only the pickup refusal, the fixture reports isStreaming, CLI failure-path test, temp-dir cleanup; remaining: (1) minor, open — the turn check counts steering and the pickup turn together; baseline after steering and require +1 after pickup; (2) minor, open — the "use pickup" refusal text and `turns` are runner assumptions the contract does not state; (3) minor, open — the fixture persists an idle steer, unverified against real Pi; (4) minor, closed by the runtime verdict — the exercise phase changed runtime files; (5) minor — the zhrn-plan `base:` line still ends in rc=127 (block line, not hand-edited)
  - judge: independent
  - judge_model: claude-opus-5-5
  - judged_sha: 8f4f63a6454adf4b90fd6e1162acc77a141cebc4

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none
