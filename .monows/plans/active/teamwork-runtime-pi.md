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
---
---
status: active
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
  status: in-progress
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

- 2026-12-09T03:57:08Z — runtime — start — work full phase runtime begins on HEAD f7646fd776597b8168d47844cc1c6b2016f9dc25

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 cd cli && bun test tests/unit/teamwork/runtime.test.ts rc=1

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 cd cli && bun test tests/unit/teamwork/pi.test.ts rc=1

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 (cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh rc=0

- 2026-12-09T03:57:25Z — runtime — decision — baseline: f7646fd776597b8168d47844cc1c6b2016f9dc25 grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh rc=1

- 2026-12-09T04:05:47Z — runtime/T1 — done — TeamworkRuntime contract and deterministic mock cover spawn, send/steer, inspect, stop and pickup; check `cd cli && bun test tests/unit/teamwork/runtime.test.ts` rc=0 (1 pass); surfaces: cli/src/teamwork/types.ts, cli/src/teamwork/mock.ts, cli/tests/unit/teamwork/runtime.test.ts; tested source: HEAD 58dfad5eef2c7224a97b47e27da59c49867ceec3 plus tracked dirty diff and relevant untracked inputs sha256 46d5a173329b; test red first: missing module before implementation
- 2026-12-09T04:05:47Z — runtime/T2 — done — pi-mono JSONL RPC adapter covers spawn, prompt/steer/follow-up, inspect, stop and pickup by stable session id using a deterministic protocol fixture with no model credential; check `cd cli && bun test tests/unit/teamwork/pi.test.ts` rc=0 (1 pass); surfaces: cli/src/teamwork/pi.ts, cli/tests/unit/teamwork/pi.test.ts, cli/tests/fixtures/teamwork/fake-pi.ts; tested source: HEAD 58dfad5eef2c7224a97b47e27da59c49867ceec3 plus tracked dirty diff and relevant untracked inputs sha256 46d5a173329b; test red first: missing module before implementation
- 2026-12-09T04:05:47Z — runtime/T3 — done — models.json now carries logical exact judge profiles `capable` and `frontier`; the guard accepts profile keys exactly while preserving legacy opus/fable family expansion, and the policy script validates profile runtime/tier shape; check `(cd cli && bun test tests/unit/plan/guard.test.ts) && bash scripts/ci/test-agent-models.sh` rc=0 (70 guard tests, agent models OK); surfaces: models.json, cli/src/plan/guard.ts, cli/tests/unit/plan/guard.test.ts, scripts/ci/test-agent-models.sh, skills/stages/check/references/check-validation.md; tested source: HEAD 58dfad5eef2c7224a97b47e27da59c49867ceec3 plus tracked dirty diff and relevant untracked inputs sha256 46d5a173329b
- 2026-12-09T04:05:47Z — runtime/T4 — done — teamwork now names TeamworkRuntime operations as the core control plane, keeps Claude operational detail as one adapter, and documents pi-mono RPC/session-id plus explicit-worktree and non-sandbox constraints; check `grep -q "TeamworkRuntime" skills/poteto/playbooks/teamwork.md && grep -q "pi-mono" skills/poteto/playbooks/teamwork.md && bash scripts/ci/validate-skills.sh` rc=0 (22 skills valid); surfaces: skills/poteto/playbooks/teamwork.md; tested source: HEAD 58dfad5eef2c7224a97b47e27da59c49867ceec3 plus tracked dirty diff and relevant untracked inputs sha256 46d5a173329b

- 2026-12-09T04:11:35Z — exercise — decision — owner instruction is to implement now rather than wait for the unavailable Claude/opus gate, so exercise implementation proceeds with runtime locally proof-green but not independently gated; this is a process deviation recorded explicitly, not a gate verdict
- 2026-12-09T04:11:35Z — exercise — start — work full phase exercise begins on HEAD 694304b8f4b424baf803e87fd55a477349071dad
- 2026-12-09T04:11:35Z — exercise/T1 — done — reusable runtime-conformance runner deterministically exercises spawn, steering, inspection, explicit stop, rejected send-after-stop, pickup and first post-pickup turn against mock and the Pi RPC protocol fixture; check `cd cli && bun test tests/unit/teamwork/conformance.test.ts` rc=0 (2 pass); surfaces: cli/src/teamwork/conformance.ts, cli/tests/unit/teamwork/conformance.test.ts; tested source: HEAD 694304b8f4b424baf803e87fd55a477349071dad plus tracked dirty diff and relevant untracked inputs sha256 c3646c63b42d; test red first: missing module before implementation
- 2026-12-09T04:11:35Z — exercise/T2 — done — `zhrn teamwork conformance --runtime mock` prints JSON evidence and exits 0, `--runtime pi --pi-bin <fixture>` passes without credentials in unit coverage, and `zhrn plan` dispatch remains the first fast path in cli.ts; check `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` rc=0; surfaces: cli/src/teamwork/cli.ts, cli/src/cli.ts, cli/src/cli-installer.ts, cli/tests/unit/cli.test.ts; tested source: HEAD 694304b8f4b424baf803e87fd55a477349071dad plus tracked dirty diff and relevant untracked inputs sha256 c3646c63b42d; real Pi 1.8.0 smoke reached the expected no-API-key refusal rather than an argument/protocol error
- 2026-12-09T04:11:35Z — exercise/T3 — done — final local gates pass; check `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` rc=0 (typecheck, full Bun suite, 22 skills valid, 62 skill-script tests); surfaces: none (read-only validation); tested source: HEAD 694304b8f4b424baf803e87fd55a477349071dad plus tracked dirty diff and relevant untracked inputs sha256 c3646c63b42d

- 2026-12-09T04:31:32Z — exercise/T4 — done — Devin Review findings are fixed without weakening explicit recovery semantics: pickup itself is the first post-pickup turn, missing pi executables become JSON conformance failures, pickup verifies restored session entries before prompting, relative pi executables resolve before cwd changes, missing sessions require explicit pickup, spawn/pickup failures clean up child processes, prompts queue as follow-up while streaming, and judge profiles remain runtime-neutral; checks `cd cli && bun test tests/unit/teamwork/conformance.test.ts tests/unit/teamwork/pi.test.ts tests/unit/cli.test.ts` rc=0 (15 pass) and `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` rc=0 (511 Bun tests, 22 skills valid, 62 skill-script tests); surfaces: cli/src/teamwork/*.ts, cli/tests/unit/teamwork/*.ts, cli/tests/fixtures/teamwork/fake-pi.ts, cli/tests/unit/cli.test.ts, models.json, cli/src/plan/guard.ts, scripts/ci/test-agent-models.sh, skills/poteto/playbooks/teamwork.md; tested source: HEAD 6984500f71098ecb51390469d32b41f69b1a57a4; review evidence: 4 automated findings triaged resolved at 3c35565, 36ef0d2, 3036d56, ffee895

- 2026-12-09T04:37:41Z — exercise/T5 — done — the fresh Devin Review finding is fixed: pickup verification now requires a restored user-message entry rather than exact original prompt bytes, so Pi input-hook/template transformation does not falsely reject recovery while a fresh empty session still fails closed; checks `cd cli && bun test tests/unit/teamwork/pi.test.ts tests/unit/teamwork/conformance.test.ts` rc=0 (6 pass) and `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` rc=0 (512 Bun tests, 22 skills valid, 62 skill-script tests); surfaces: cli/src/teamwork/pi.ts, cli/tests/unit/teamwork/pi.test.ts, cli/tests/fixtures/teamwork/fake-pi.ts; tested source: HEAD 82b7b814743e91c1f7226c6b05b20c8310a2e221; review evidence: 1 automated finding triaged resolved at 82b7b81

- 2026-12-09T04:45:37Z — exercise/T6 — done — pushed the review-fix handoff at 7c6790f250132036b79cd6be0cb77cf9c45fe40e; external validation is green: PR #410 CI 13/13 passed and fresh Devin Review at the same head returned 0 findings; the branch remains open and unmerged; surfaces: PR #410, .monows/plans/active/teamwork-runtime-pi.md; tested source: pushed HEAD 7c6790f250132036b79cd6be0cb77cf9c45fe40e

- 2026-12-09T07:46:31Z — exercise/T7 — done — merged the base branch's completed live-exercise evidence and closure into this stacked branch, then applied the teamwork documentation follow-ups that belong to the runtime-neutral contract: Supervisor reports and coordinator tick entries are plan-Log records, coordinator liveness is judged through runtime `inspect` (Claude: `claude agents --json --all`), and crash pickup without a handoff uses the same unpublished-owner create-only lease rule; checks `bash scripts/ci/validate-skills.sh` rc=0 (22 skills valid) and required teamwork proof greps present; surfaces: skills/poteto/playbooks/teamwork.md, .monows/plans/active/swarm-teamwork-upstream-sync.md; tested source: HEAD 3d1a7df886779002d6d89642e32393ae64f7add5 plus the uncommitted teamwork.md and plan diff

## Validation

## Current State and Next Action
- active_phase: exercise
- lifecycle_status: in-progress
- blockers: no formally gated independent judgment yet; logical judge profiles cannot gate their own introducing range because the guard reads the range-base models.json, and no credentialed legacy opus/fable judge is available
- open_items: owner review/merge decision; formal runtime and exercise gates after a valid independent judge is available under the then-current range-base policy
- exact_next_action: hand off unmerged and ungated; do not merge from this session
