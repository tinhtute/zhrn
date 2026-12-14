---
zhrn-plan: 1
lane: high-risk
base: b15f95931e82d6b47d3ef26391da4ca7e47094d5 rc=2
phase: profile
phase: herdr
after: herdr profile
phase: rex
after: rex profile
p: profile 1 output,unit,integration	cd cli && bun test tests/unit/runtime/profile.test.ts	cd cli && bun test tests/unit/runtime/detect.test.ts	cd cli && bun test tests/unit/runtime/registry.test.ts	grep -q "zhrn runtime detect" skills/stages/work/references/work-swarm.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/teamwork.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/swarm.md && bash scripts/ci/validate-skills.sh && (cd cli && umask 022 && bun test tests/unit/projection)
p: herdr 1 output,unit,integration	cd cli && bun test tests/unit/teamwork/herdr.test.ts	cd cli && bun run src/cli.ts teamwork conformance --runtime herdr
p: rex 1 output,unit,integration	cd cli && bun test tests/unit/teamwork/rex.test.ts	cd cli && bun run src/cli.ts teamwork conformance --runtime rex	bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh
v: profile 1 APPROVED gate independent opus f4057c5af37482be89bda2b940000d2d5477e2d9 3be00bdc3a42
p: herdr 2 output,unit,integration	cd cli && bun test tests/unit/teamwork/herdr.test.ts	cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts
p: rex 2 output,unit,integration	cd cli && bun test tests/unit/teamwork/rex.test.ts	cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts	bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh
v: herdr 1 APPROVED gate independent opus 16f6b34a30bb634cf7f6c0ba986f2ab5cd8ae6c3 d599dfe6a124
v: rex 1 APPROVED gate independent opus a9387ceaf6227ae3508625ffd117635f9fa99855 4ff0ec0468be
v: profile 2 APPROVED full independent opus 368d5de6e1cbc20462d8e3fd63eaccea885e0f96 3be00bdc3a42
v: herdr 2 APPROVED full independent opus 368d5de6e1cbc20462d8e3fd63eaccea885e0f96 d599dfe6a124
v: rex 2 APPROVED full independent opus 368d5de6e1cbc20462d8e3fd63eaccea885e0f96 4ff0ec0468be
---
---
status: active
lane: high-risk
---
# Multi-ADE runtime adapters for swarm and teamwork

## Goal
- outcome: an agent running `work` swarm or `teamwork` learns its host and terminal runtime from one command, `zhrn runtime detect`, instead of host-specific prose. Each runtime's spawn, send, inspect, stop, pickup, tick, PR-wait and read-only behaviour lives in one embedded profile file. herdr and rex get TeamworkRuntime code adapters that pass the conformance exercise. T3 Code is described by profile only, because its orchestration is MCP tools that only an agent can call.
- success_signal: `cd cli && bun test tests/unit/runtime tests/unit/teamwork` passes; `zhrn teamwork conformance --runtime herdr` and `--runtime rex` exit 0 on this machine; inside T3, `zhrn runtime detect --json` reports `"host": "t3"`; and `work-swarm.md`, `swarm.md` and `teamwork.md` name `zhrn runtime detect` in place of their per-host rules
- actors: the owner (therealtinhtute); coding agents running swarm or teamwork from Claude Code, T3 Code, Codex or Pi, inside a terminal host (herdr, rex) or none
- authority: owner decisions 2026-12-14 in session f2664e50: "Code + profile" for multi-ADE adapters (T3, herdr, rex), install the rex server (done with `install.sh --user`), write the plan and then work. Existing contract: `cli/src/teamwork/types.ts` `TeamworkRuntime` and plan `.monows/plans/completed/teamwork-runtime-pi.md`. Tool sources: the T3 `delegate_task` schema (role + target model, no agent type, narrow runtime modes "pause for human approval, not read-only"); `herdr agent --help`; the rex CLI docs at superlogical.com/rex/docs/reference/cli (`rex new --cwd`, `send`, `capture`, `block inspect --json`, `kill`, `REX_BLOCK`/`REX_SERVER`, OSC 7501 program status)
- requirements:
  - R1: one embedded profile file, `cli/src/runtime/runtimes.json`, lists every supported runtime with its kind (`code` or `profile`), its detection env markers, and the mechanism for each of spawn, send, inspect, stop, pickup, tick, pr_wait and read_only, or `unsupported` | acceptance: `cd cli && bun test tests/unit/runtime/profile.test.ts` | source: owner 2026-12-14
  - R2: `zhrn runtime detect [--json]` reports two axes from the environment: host (t3, claude-code, codex, pi, unknown) and terminal (rex, herdr, none), each with its profile. T3 wins over claude-code when `CLAUDE_CODE_ENTRYPOINT=t3-code` or `T3CODE_THREAD_ID` is set | acceptance: `cd cli && bun test tests/unit/runtime/detect.test.ts` | source: owner 2026-12-14, env observed in T3
  - R3: every `kind: code` profile has a registered TeamworkRuntime adapter, and every registered adapter has a profile | acceptance: `cd cli && bun test tests/unit/runtime/registry.test.ts` | source: owner 2026-12-14
  - R4: `work-swarm.md`, `swarm.md` and `teamwork.md` point to `zhrn runtime detect` for host behaviour (background spawn, isolation, read-only, PR wait, tick) and keep no per-host rules that the profile also states | acceptance: `grep -q "zhrn runtime detect" skills/stages/work/references/work-swarm.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/teamwork.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/swarm.md && bash scripts/ci/validate-skills.sh && (cd cli && umask 022 && bun test tests/unit/projection)` | source: owner 2026-12-14
  - R5: a herdr adapter implements TeamworkRuntime over `herdr agent` (and `herdr pane`/`workspace` where needed) and passes conformance with a deterministic stub agent, no model credential | acceptance: `cd cli && bun test tests/unit/teamwork/herdr.test.ts && bun run src/cli.ts teamwork conformance --runtime herdr` | source: owner 2026-12-14
  - R6: a rex adapter implements TeamworkRuntime over the rex CLI and passes conformance with the same stub agent | acceptance: `cd cli && bun test tests/unit/teamwork/rex.test.ts && bun run src/cli.ts teamwork conformance --runtime rex` | source: owner 2026-12-14
  - R7: the ordinary TypeScript and skill gates pass on the final tree | acceptance: `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh` | source: AGENTS.md Gate Commands
- non-goals:
  - NG1: no T3 code adapter: `delegate_task` and `watch_pull_request` are MCP tools that a script cannot call
  - NG2: no change to `scripts/ci/**`, `cli/src/installer/**` or `.github/**` (high-risk paths); new checks run under `bun test`
  - NG3: no live model-backed agent in conformance; a stub agent program stands in
  - NG4: no claim that herdr or rex isolates or sandboxes anything; worktrees stay the controller's job
  - NG5: no merge of this branch

## Phases and Verification
- approach: three phases on branch `feat/multi-ade-runtime` off `origin/master`.
  - `profile` adds the embedded `runtimes.json`, `zhrn runtime detect`, and the registry test, then replaces the per-host playbook prose with one pointer.
  - `profile` also adds a deterministic stub agent, `cli/tests/fixtures/stub-agent`, used by both adapter phases. It reads prompts on stdin and appends each one as a turn to `.zhrn-stub/<sessionId>.turns` under its cwd, so turn counts survive stop and pickup. The session id comes from the environment.
  - `herdr` and `rex` each add a TeamworkRuntime adapter and a `--runtime` value for `zhrn teamwork conformance`. Each adapter phase also flips its own `runtimes.json` entry from `kind: profile` to `kind: code`.
  - The command comes from an adapter constructor option and a new `--agent-cmd` flag in the style of `--pi-bin`; it defaults to the stub agent. `TeamworkSpawnSpec` stays unchanged.
  - `herdr` and `rex` both edit `cli/src/teamwork/cli.ts` and `runtimes.json`, so they run serially (herdr first) even though each depends only on `profile`.
  - Rejected: (a) instruction-only adapters in each playbook, which drift per host and cannot be tested; (b) a T3 code adapter, which is impossible because T3 orchestration is MCP tools only an agent can call.
- constraints:
  - Work only inside the branch worktree; never touch the `feat/onboard-verify` checkout.
  - No `--no-verify`, no force push, no merge.
  - Keep `.monows/plans/completed/` immutable.
  - Stay off `scripts/ci/**`, `cli/src/installer/**` and `.github/**`.
  - Conformance runs in its own herdr workspace or rex session, which it creates and removes; it never touches the owner's existing sessions.
- risks:
  - herdr `agent start` accepts only its supported kinds. → The adapter spawns arbitrary commands at pane level (`workspace create --no-focus`, `pane run`, `pane read`, `workspace close`) and uses `agent start --kind` only when a kind is given. The headless route was proven on 2026-12-14 (see Log).
  - rex has no agent concept. → Liveness comes from block existence: `rex block inspect <block> --json` returns rc 0 while the block is live and rc 3 after `rex kill`. Turns come from the stub's turn file. OSC 7501 status is optional detail. The route was proven on 2026-12-14 (see Log).
  - Env detection can misfire inside nested hosts (T3 runs Claude Code, which can run inside rex). → Detection reports host and terminal as two separate axes, and its unit tests cover every nesting seen on this machine.
- recovery: revert this branch's commits. master keeps the current prose playbooks and the Pi adapter.
- seams:
  - existing: `TeamworkRuntime` in `cli/src/teamwork/types.ts`, `runTeamworkConformance`, the `zhrn teamwork conformance` CLI
  - new: `cli/src/runtime/` (profile loader, `detect`), the `zhrn runtime detect` CLI
  - docs: `skills/stages/work/references/work-swarm.md`, `skills/poteto/playbooks/{swarm,teamwork}.md`
- phase_slug: `profile`
  status: in-progress
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/runtime/`, `cli/src/cli.ts` dispatch, `cli/tests/unit/runtime/`, `skills/stages/work/references/work-swarm.md`, `skills/poteto/playbooks/swarm.md`, `skills/poteto/playbooks/teamwork.md` | avoided: `cli/src/installer/**`, `scripts/ci/**`, `cli/src/teamwork/pi.ts`
  - escalate_when: the profile cannot state T3's PR wait or read-only behaviour without contradicting `ship.md` Land or the AGENTS.md merge method (owner decision); or adding `zhrn runtime` slows `zhrn plan` dispatch
  - wave 1:
    - T1 profile, detect and stub: `runtimes.json` with claude-code, t3, codex and pi, plus herdr and rex as `kind: profile` until their phases; the loader; the stub agent `cli/tests/fixtures/stub-agent`; `detect(env)` returning host and terminal; `zhrn runtime detect [--json]` (owner: engineer, writes `cli/src/runtime/`, `cli/src/cli.ts`, `cli/tests/fixtures/stub-agent`, `cli/tests/unit/runtime/profile.test.ts`, `cli/tests/unit/runtime/detect.test.ts` only) — output: command and tests — check: `cd cli && bun test tests/unit/runtime/profile.test.ts tests/unit/runtime/detect.test.ts` — stop_if: detection needs anything beyond env vars (process tree, sockets)
  - wave 2:
    - T2 registry test: assert that the `kind: code` profiles match the registered `--runtime` values in `cli/src/teamwork/cli.ts`; `mock` is a test runtime, not an ADE, so the test exempts it by name (owner: engineer, writes `cli/src/teamwork/cli.ts`, `cli/tests/unit/runtime/registry.test.ts` only) — output: the test — check: `cd cli && bun test tests/unit/runtime/registry.test.ts` — stop_if: the registry needs a runtime import cycle
    - T3 playbook pointer: replace the per-host spawn, background, isolation, read-only, PR-wait and tick rules with `zhrn runtime detect --json` plus a one-line reading guide; keep host-neutral rules (owner: worker, writes the three playbook files only) — output: the edited docs — check: `grep -q "zhrn runtime detect" skills/stages/work/references/work-swarm.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/teamwork.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/swarm.md && bash scripts/ci/validate-skills.sh && (cd cli && umask 022 && bun test)` — stop_if: a rule exists only for one host and has no profile field
  - phase check: `cd cli && bun test tests/unit/runtime/profile.test.ts` `cd cli && bun test tests/unit/runtime/detect.test.ts` `cd cli && bun test tests/unit/runtime/registry.test.ts` `grep -q "zhrn runtime detect" skills/stages/work/references/work-swarm.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/teamwork.md && grep -q "zhrn runtime detect" skills/poteto/playbooks/swarm.md && bash scripts/ci/validate-skills.sh && (cd cli && umask 022 && bun test tests/unit/projection)`
- phase_slug: `herdr`
  status: in-progress
  - goal: R5 | depends_on: profile
  - surfaces: `cli/src/teamwork/herdr.ts`, `cli/src/teamwork/cli.ts`, `cli/src/runtime/runtimes.json` (the herdr entry only), `cli/tests/unit/teamwork/herdr.test.ts`, `cli/tests/fixtures/fake-herdr`, the `--runtime` lists in `cli/src/cli-installer.ts`, `cli/tests/unit/cli.test.ts` and `cli/tests/unit/runtime/registry.test.ts`, the runtime list in `skills/poteto/playbooks/teamwork.md` | avoided: the owner's herdr sessions and workspaces
  - escalate_when: herdr cannot create a pane or workspace without an attached client; or conformance would have to touch an existing session
  - wave 1:
    - T1 stub agent and herdr adapter: spawn runs `workspace create --cwd --no-focus`, then `pane run` with the agent command (or `agent start --kind` when a kind is given); send uses `pane run`; inspect checks the pane in `pane list` and reads turns from the stub's turn file; stop runs `workspace close`; pickup respawns under the same session id with the prompt. The live conformance run starts its own herdr server with a short `XDG_CONFIG_HOME` under `/tmp` and stops it afterwards (owner: engineer, writes the surfaces above only) — output: adapter, unit tests and conformance with a faked herdr binary (`--herdr-bin`), and a live conformance run as evidence — check: `cd cli && bun test tests/unit/teamwork/herdr.test.ts && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts`; live: `cd cli && bun run src/cli.ts teamwork conformance --runtime herdr --cwd <temp dir>` — stop_if: the live run leaves a pane or workspace behind
  - phase check: `cd cli && bun test tests/unit/teamwork/herdr.test.ts` `cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts`
- phase_slug: `rex`
  status: planned
  - goal: R6, R7 | depends_on: profile
  - surfaces: `cli/src/teamwork/rex.ts`, `cli/src/teamwork/cli.ts`, `cli/src/runtime/runtimes.json` (the rex entry only), `cli/tests/unit/teamwork/rex.test.ts`, `cli/tests/fixtures/fake-rex`, the `--runtime` lists in `cli/src/cli-installer.ts`, `cli/tests/unit/cli.test.ts` and `cli/tests/unit/runtime/registry.test.ts`, the runtime list in `skills/poteto/playbooks/teamwork.md` | avoided: the owner's rex sessions
  - escalate_when: `rex block inspect --json` exposes neither the program status nor the process; or the rex server needs root
  - wave 1:
    - T1 rex adapter: spawn runs `rex new` with a unique label, `--cwd`, `--json` and the agent command, then saves the session and block ids from the JSON; send uses `rex send -b` with the block id; inspect treats `rex block inspect` rc 0 as live and rc 3 as stopped, and reads turns from the stub's turn file; stop uses `rex kill` with the session id; pickup starts a new session under the same session id with the prompt (owner: engineer, writes the surfaces above only) — output: adapter, unit tests and conformance with a faked rex binary (`--rex-bin`), and a live conformance run as evidence — check: `cd cli && bun test tests/unit/teamwork/rex.test.ts && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts`; live: `cd cli && bun run src/cli.ts teamwork conformance --runtime rex --cwd <temp dir>` — stop_if: the live run leaves a session behind
  - wave 2:
    - T2 final gates (owner: test-runner, writes nothing) — output: failures only — check: `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh` — stop_if: a pre-existing failure outside this branch's surfaces appears; report it, do not fix it
  - phase check: `cd cli && bun test tests/unit/teamwork/rex.test.ts` `cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts` `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh`

## Log

- 2026-12-14T04:25:11Z — profile — decision — spike: herdr 0.9.5 runs headless. An isolated `herdr server` under a short `XDG_CONFIG_HOME` in `/tmp` accepted `workspace create --no-focus`, `pane run`, `pane read` and `workspace close`, and `herdr server stop` left no process. A long socket path fails with a sun_path length error.
- 2026-12-14T04:25:11Z — profile — decision — spike: `rex new … --json -- sh -c …` returned session and block ids. `rex send -b` delivered a line and `rex capture -b` showed the reply. `rex block inspect <block> --json` returned rc 0 while live and rc 3 after `rex kill`, and `rex ls` was empty afterwards.

- 2026-12-14T04:25:47Z — profile — start — phase profile from f170f3f; executed in-session, no sub-agents (three small tasks with disjoint files)
- 2026-12-14T04:25:47Z — profile — decision — baseline: f170f3f phase proofs rc=2 at plan new (tests absent); recorded by zhrn plan new as base rc=2
- 2026-12-14T04:31:25Z — profile/T1 — done — `cd cli && bun test tests/unit/runtime/profile.test.ts tests/unit/runtime/detect.test.ts` rc=0 (11 pass); red first: both files failed with Cannot find module src/runtime/profile. Changed `cli/src/runtime/{runtimes.json,profile.ts,detect.ts,cli.ts}`, `cli/src/cli.ts` (lazy `runtime` branch after `plan`), `cli/tests/fixtures/stub-agent`. Compiled `bun build --compile` binary embeds the JSON (`zhrn runtime detect` from `/`). Env markers: T3/Claude from this session, HERDR_PANE_ID and HERDR_ENV from a live herdr pane, PI_SESSION_ID from pi 1.10.0 `bash.js`, CODEX_SESSION_ID from codex 0.177.4 binary strings (not live-verified). tested source f170f3f + dirty diff sha256 81bbabfae5cb; stop_if: not matched
- 2026-12-14T04:31:25Z — profile/T2 — done — `cd cli && bun test tests/unit/runtime/registry.test.ts` rc=0 (3 pass); red first: unhandled error, `TEAMWORK_RUNTIMES` not exported. Mutation: rex flipped to `kind: code` failed the parity test, restored. `cli/src/teamwork/cli.ts` now derives usage and the refusal from `TEAMWORK_RUNTIMES`; the existing `tests/unit/cli.test.ts` message stays byte-identical. tested source f170f3f + dirty diff sha256 81bbabfae5cb; stop_if: not matched
- 2026-12-14T04:31:25Z — profile/T3 — done — the three greps + `bash scripts/ci/validate-skills.sh` (23 valid) + `cd cli && umask 022 && bun test` rc=0 (808 pass, 1 skip, 0 fail); typecheck 0 errors. Pointers added to `work-swarm.md` (Models per role, Fan out), `swarm.md` step 3, `teamwork.md` Runtime adapter; no host rule removed, the Claude and pi asides stay as those profiles' values. tested source f170f3f + dirty diff sha256 81bbabfae5cb; stop_if: not matched
- 2026-12-14T04:31:25Z — profile — decision — escalate_when not matched: T3 pr_wait (`watch_pull_request`, then end the turn, no merge decision) adds a host wait and leaves ship.md Land's merge rules alone; `zhrn plan` dispatch is unchanged because `runtime` loads lazily after the `plan` branch
- 2026-12-14T04:42:52Z — profile — decision — owner decision 2026-12-14 (gate finding F3): T3 pr_wait is `watch_pull_request`, then end the turn; on wake re-check `gh pr checks` before any merge, since a wake is not a merge decision; `unwatch_pull_request` before handback. AGENTS.md's merge method stays unchanged for other hosts. Supersedes the earlier escalate_when entry.
- 2026-12-14T04:42:52Z — profile — decision — gate finding F1: a worker inherits its controller's environment (pi.ts spawns with `env: process.env`), so runtimes.json lists hosts inner-first (pi, codex, t3, claude-code). `ZHRN_HOST`/`ZHRN_TERMINAL` force a profile, an unknown name exits 2, and `detect` reports every match (`matched.hosts`, `matched.terminals`) so a nested match stays visible.
- 2026-12-14T04:42:52Z — profile — decision — T3 ops source (F4): the T3 Code orchestration section of this session's host system prompt (session f2664e50): delegate_task, task_cancel, watch_pull_request, no read-only enforcement. No public T3 doc was found.
- 2026-12-14T04:42:52Z — profile — decision — markers (F5, F7): `CODEX_SESSION_ID` comes from codex 0.177.4 binary strings, not a live session; a wrong marker fails safe (codex is not detected and the host falls through). A live rex probe found only `REX_BLOCK` and `REX_BIN_DIR` inside a block, so `REX_SERVER` was dropped from rex detect. The herdr `pane list` and `agent start` forms come from `herdr --help` output, not the spike.
- 2026-12-14T04:42:52Z — profile — done — gate fixes F1–F10 at 301919c: the 4 phase proofs rc=0; `cd cli && umask 022 && bun test` rc=0 (813 pass, 1 skip, 0 fail); typecheck 0 errors; validate-skills 23 valid. Red first: detect.test.ts failed the nested-host and override tests before detect.ts changed, and stub-agent.test.ts failed because the stub dropped an unterminated last stdin line (fixed with `read || [ -n ]`). teamwork.md now states isolation, tick and read-only only through the profile (F2); work-swarm.md says what a null host means (F8).
- 2026-12-14T04:45:04Z — profile — decision — F11: the F3 decision is the owner's own in-session AskUserQuestion answer, verbatim "watch_pull_request (Recommended)", given 2026-12-14 in session f2664e50; the coordinator only recorded it.
- 2026-12-14T04:51:07Z — profile — decision — herdr and rex proofs amended (p2, faa8a27): CI's plan-guard-range re-runs every proof on ubuntu-latest without herdr or rex, and check-validation.md forbids proofs that need a binary. Proofs now run conformance against faked binaries; the live `teamwork conformance --runtime herdr|rex` run stays required by R5/R6 acceptance as gate evidence (Log done entry, judge re-run, proof_gaps), not as a proof. The rex final gate runs under `umask 022`: baseline.test.ts fails under the local umask 002 (pre-existing, outside this branch, not fixed here). Gate requests F14 and F15 were closed in 4a84685.
- 2026-12-14T04:54:39Z — herdr — start — phase herdr from 748dd81; executed in-session, no sub-agents (one adapter, disjoint from profile)
- 2026-12-14T04:54:39Z — herdr/T1 — done — `cd cli && bun test tests/unit/teamwork/herdr.test.ts` rc=0 (3 pass) and `cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts` rc=0; full `umask 022 bun test` 816 pass, 1 skip, 0 fail; typecheck clean; validate-skills 23 valid. Red first: herdr.test.ts failed with Cannot find module src/teamwork/herdr; then conformance failed `first post-pickup turn: expected at least 3, got 2` until pickup waited for its persisted turn; registry parity failed while herdr was registered but still `kind: profile`. Live (evidence, not a proof): `cd cli && bun run src/cli.ts teamwork conformance --runtime herdr --cwd <mktemp -d>` on herdr 0.9.5 rc=0 ok:true, turns 2 -> 3, 0.54 s; afterwards no herdr server, stub process or /tmp/zh-* dir remained, and no owner server was running. A compiled zhrn passes with `--agent-cmd <stub>` and fails asking for `--agent-cmd` without it (no tests/ tree).
- 2026-12-14T04:54:39Z — herdr — decision — the adapter works at pane level and never calls `herdr agent start --kind`: TeamworkSpawnSpec has no kind field and the plan keeps it unchanged. Turns come from the agent's `.zhrn-stub/<session>.turns`, so a real agent command must keep that contract (the stub does). The private server drops every HERDR_* variable so a run inside herdr cannot reach the owner's server; the fake records a leaked HERDR_SOCKET_PATH and the test asserts none.
- 2026-12-14T05:06:37Z — herdr — decision — independent check (opus, agent a98d84b7f6d7d2682) at 1d1ed5b: APPROVE_WITH_REQUESTS, F1 major and F2–F6 minor; all fixed before the gate. F1: the agent command is typed with `exec`, so on real herdr 0.9.5 the pane and its workspace close when the agent exits (probed: `pane list --workspace` then fails `workspace_not_found`, `pane run` fails `pane_not_found`); `send` checks the pane is listed before typing, inspect maps the not-found codes to missing, and stop treats them as already closed. F2: the session is recorded only after `pane run` succeeds; a failed start closes its workspace. F3: a test reads the turns file back for quotes, `$`, `&`, `;` and `$(...)`. F4: SIGINT and SIGTERM stop the private server and remove its directory (exit 130/143). F5: fake-herdr honors `--workspace`, prints herdr's JSON not-found errors and closes a pane when its command exits. F6, correcting the 04:54 entry: the owner's server (`herdr --session quaqua server`, pid 33919) was running during that live run; the private server never touched it.
- 2026-12-14T05:06:37Z — herdr/T1 — done — fixes red first: on the 1d1ed5b adapter the exit test timed out (send typed into the pane) and the failed-start test failed (`already running`); now `cd cli && bun test tests/unit/teamwork/herdr.test.ts` 7 pass, 6 runs in a row; registry+cli proof rc=0; full `umask 022 bun test` 820 pass, 1 skip, 0 fail; tsc clean; validate-skills 23 valid. Live herdr 0.9.5: an agent that exits reads `missing`, send refuses naming pickup and no file is created by the typed text; `teamwork conformance --runtime herdr` ok:true. No leftover herdr, stub, sleep process or /tmp/zh-* dir; the owner's quaqua server untouched.
- 2026-12-14T05:10:16Z — rex — start — phase rex from bb011fc; executed in-session, no sub-agents (one adapter, mirrors herdr)
- 2026-12-14T05:15:19Z — rex/T1 — done — `cd cli && bun test tests/unit/teamwork/rex.test.ts` rc=0 (6 pass), and with `tests/unit/runtime tests/unit/cli.test.ts` 37 pass, 0 fail on 5 consecutive runs; red first: Cannot find module src/teamwork/rex, then 5/6 with `unknown teamwork conformance argument '--rex-bin'`. `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh'` rc=0 (826 pass, 1 skip, 0 fail; typecheck; package deterministic); validate-skills 23 valid. Changed `cli/src/teamwork/{rex,cli}.ts`, `cli/tests/fixtures/fake-rex`, `cli/tests/unit/teamwork/rex.test.ts`, `cli/src/runtime/runtimes.json` (rex `kind: code`), `cli/src/cli-installer.ts` usage, `cli/tests/unit/cli.test.ts`, `skills/poteto/playbooks/teamwork.md`. Live on rex: `zhrn teamwork conformance --runtime rex` ok:true (turns 1→2→3), an agent that exits reads missing and send refuses with pickup, the prompt `-start: it's "$HOME" & echo x; $(id)` and the steer `--steer: don't run $(id) ; echo pwned` were persisted byte-exact; `rex ls --json` empty before and after
- 2026-12-14T05:15:19Z — rex — decision — each agent gets its own rex session with `--shell none`, so the agent is the block's only program and no shell is left to type into after it exits (the herdr F1 lesson). rex keeps a session after its program exits (block rc 3, session listed), so inspect and send kill that leftover session when they find the block gone. stop_if not met (no session left behind); escalate_when not met (block inspect rc 0/3 is enough, and rex.socket is a user unit)
- 2026-12-14T05:15:19Z — rex — decision — profile gate F12 and F13 closed by a live probe: `codex exec` (codex-cli 0.177.4, gpt-5.6-luna, read-only, 8,225 tokens) started from this T3-hosted Claude session exported CODEX_SESSION_ID, CODEX_THREAD_ID, CODEX_CI, CODEX_VERSION and T3CODE_THREAD_ID; `zhrn runtime detect --json` inside it chose host codex with matched hosts codex, t3, claude-code. Limit: that codex was started by Claude Code under T3, not by T3 itself; both keep T3CODE_* in the environment, which is the nesting F12 asked about
- 2026-12-14T05:24:31Z — rex — decision — independent check (opus, agent a125b41fdc761ab68) at 3afd17f: APPROVE_WITH_REQUESTS, R1 major and R2–R6 minor; all fixed before the gate. R1: send's gone-block path (rc 3) had no test, because the exit test inspected first. R2: only \r?\n was flattened, so a bare CR split a turn and control characters such as ^C passed through. R3: the fake accepted dash-led text without `--`, while real rex fails with rc 2. R4: the fake ignored `--shell`, so `--shell none` was unpinned. R5: forget dropped a session whose `rex kill` failed. R6: a timed-out or unreadable `rex new`, or two concurrent spawns of one id, could leak a session
- 2026-12-14T05:24:31Z — rex — decision — correction to the 05:15 decision entry (R4): the verifier found live that a block whose program exits returns rc 3 under rex's default shell too, so `--shell none` is not what keeps send from typing into a shell after the agent exits; the rc-3 checks in send and inspect do that. `--shell none` stays as a second guard and is now pinned by a test
- 2026-12-14T05:24:31Z — rex/T1 — done — fixes red first: on 3afd17f four of the new tests failed (one line, kill failure reported, concurrent spawn, new timeout/garbage). The fake now claims session numbers with mkdir, because its counter race had hidden the concurrent-spawn leak. Now `cd cli && bun test tests/unit/teamwork/rex.test.ts` 11 pass on 6 consecutive runs, and each of 7 mutations (drop send's rc-3 branch, the flattening, `--`, `--shell none`, the kill-failure report, the starting guard, the label cleanup) fails at least one test. `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh'` rc=0 (831 pass, 1 skip, 0 fail); registry+cli 15 pass; validate-skills 23 valid. Live on rex: send after an agent exited, with no inspect first, refused with pickup; `multi\nline\rbare-cr^Cctl` was persisted as one turn `multi line bare-cr ctl`; conformance ok:true; `rex ls --json` empty before and after
- 2026-12-14T05:41:15Z — rex — decision — independent check full (opus, agent af86aa49c2c262f03, 88.4k tokens) at 78b5671: REQUEST_CHANGES. F1 critical herdr.ts:115: a ^C or ^U in a spawn or pickup prompt discards the typed line and the rest runs as a shell command in the pane (reproduced live: markers JUDGE_PWNED_C and JUDGE_PWNED_U created). F2 major herdr.ts:137: send flattened only newlines; a bare CR split a turn and a ^C killed the agent (reproduced live). F3 major cli.ts:67: SIGINT during rex conformance left a session on the owner's rex server. F4 minor: rex imported STUB_AGENT from herdr and duplicated SAFE_SESSION, turns and flattening (the root of F2's drift). F5 minor: registry parity checked the constant, not the dispatch. R4 partial: teamwork.md step 7 and the Coordinator bullet repeated the tick and stop ops. Per phase: profile APPROVED, herdr REQUEST_CHANGES, rex APPROVE_WITH_REQUESTS.
- 2026-12-14T05:41:15Z — rex — done — check full fixes in 7bb5ef1, each test red first: shared stub.ts (STUB_AGENT, SAFE_SESSION, oneLine, stubTurns); herdr spawn and send type oneLine(text); RexTeamworkRuntime.cleanupSync plus withRexSignalCleanup on SIGINT/SIGTERM (exit 130/143, live sessions and in-flight ones by label); a dispatch test for every --runtime value; teamwork.md points at the profile tick and stop ops, the claude-code tick op names CronDelete. 6 mutations each fail a test. umask 022 test-zhrn-ts.sh 835 pass 1 skip 0 fail, deterministic package; validate-skills 23 valid. Live: the judge's herdr probes create no marker and give 5 clean turns; rex SIGINT and SIGTERM exit 130 and 143 with rex ls empty; herdr and rex conformance ok:true. 10 runs of the teamwork tests leave no fixture process.
- 2026-12-14T05:54:45Z — rex — decision — independent check full (opus, agent afd9f4dc8d94c3d88, 94.5k tokens, 9.7 min) at 02010b7: APPROVE_WITH_REQUESTS; profile APPROVED, herdr and rex APPROVE_WITH_REQUESTS; F1–F5 verified fixed (8 mutations killed, live probes). New: N1 major herdr.ts:112: each herdr spawn types its exec line, prompt included, into the pane's interactive shell, whose history file is the owner's (~/.bash_history grew 23→28 across the judge's runs; a probe shows herdr starts the pane with $SHELL, and zsh's rc sets ~/.zsh_history). N2 major herdr.ts:134, rex.ts:172: a send over 4095 bytes is cut to 4095 by the terminal's canonical line limit while send reports accepted. N3 minor rex.ts:104: rex does not flatten the spawn prompt, so a\nb counts two stub turns. R4 minor teamwork.md:7 still repeats the pi tick op and claude stop. N4 minor: top-level --help lists no runtime detect. N5 minor: unused join import in herdr.ts. G1 carried. Decision: fix N1–N5 and R4 in one batch, then a delta re-check scoped to them; G1 stays a request. The owner's history files keep the lines earlier runs wrote; the owner decides on them.
- 2026-12-14T06:07:55Z — rex — done — N1–N5 and R4 fixed in 0f1692b, each test red first: withPrivateHerdrServer starts panes with SHELL=/bin/sh, HISTFILE=/dev/null and no ENV, and the spawn line gives the agent the owner's SHELL back; stub.ts typedLine refuses a typed line over MAX_TYPED_BYTES (4095 on Linux, measured live; 1023 on macOS, unverified), counted in bytes, for herdr spawn and send and rex send; rex flattens the spawn prompt; help lists runtime detect; the unused join is gone; teamwork.md:7 names the stop op. 10 mutations each fail a test. umask 022 test-zhrn-ts.sh 839 pass 1 skip 0 fail, deterministic; validate-skills 23 valid. Live: ~/.bash_history ZHRN_STUB_SESSION count stayed 28 across herdr conformance under SHELL=bash and SHELL=zsh, ~/.zsh_history 0; herdr and rex turn bytes [11,4095,4095], a 4096-byte send refused; rex ls empty
- 2026-12-14T06:07:55Z — rex — decision — independent delta re-check (opus, agent aa1e5995d314781f5, 59.6k tokens, 6.5 min) at 0f1692b, scoped to N1–N5 and R4: APPROVE_WITH_REQUESTS; all six resolved (11 mutations, 10 killed; live herdr and rex). New: D1 major herdr.ts:113: typedLine threw after workspace create, outside the cleanup, so a refused spawn left an orphan workspace (live 0→1). D2 minor: the agent inherits HISTFILE=/dev/null and loses ENV. D3 minor: the agent's SHELL comes from process.env, not baseEnv. D4 minor: no test at exactly MAX+1 (mutation > MAX+1 survived). D5 minor: the cap applies to raw-mode agents too and is undocumented. The judge's base-control runs at 8234cfb added 1 line to ~/.bash_history (now 29) and 2 to ~/.zsh_history. Decision: fix D1 and D4, re-gate them; D2, D3, D5 stay requests
- 2026-12-14T06:07:55Z — rex — done — D1 and D4 fixed in 1151a91, red first (the refused spawn left a pane in the fake): herdr builds and checks the spawn line before workspace create; a typedLine test pins MAX passes and MAX+1 throws, so the > MAX+1 mutation now fails. Teamwork tests 44 pass; umask 022 test-zhrn-ts.sh 839 pass 1 skip 0 fail, deterministic 45fbf4db. Live herdr: workspaces 0→0 after a refused spawn; bash_history count stayed 29; no fixture process left

## Validation
- 2026-12-14T04:45:04Z — phase `profile` — verdict: APPROVED — mode: gate
  - `cd cli && bun test tests/unit/runtime/profile.test.ts` — pass
  - `cd cli && bun test tests/unit/runtime/detect.test.ts` — pass
  - `cd cli && bun test tests/unit/runtime/registry.test.ts` — pass
  - `cd cli && umask 022 && bun test` — pass (814 tests, 0 fail per the judge; 813 pass, 1 skip locally)
  - scope: on target — profile, detect, registry test, stub agent and the playbook pointers; F1–F10 from the first gate resolved
  - proof_classes: output, unit, integration
  - requirements: R1 met (profile.test.ts) | R2 met (detect.test.ts, compiled binary run) | R3 met (registry.test.ts) | R4 met (greps + validate-skills; grep-only)
  - rollback_point: f170f3f
  - requests: F12 runtimes.json:27 codex-before-t3 order unobserved in a codex-in-T3 env; F13 runtimes.json:31 CODEX_SESSION_ID live-verify before the final phase; F14 detect.ts:29 say ZHRN_HOST/ZHRN_TERMINAL are per-command, never exported; F15 teamwork.md:7 the remaining /loop and pi tick asides repeat the tick op (F11 answered in the Log)
  - proof_gaps: judge: independent is testimony; CODEX_SESSION_ID not live-verified; codex-under-T3 environment unobserved
  - judge: independent
  - judge_model: opus
  - judged_sha: f4057c5af37482be89bda2b940000d2d5477e2d9

- 2026-12-14T05:08:49Z — phase `herdr` — verdict: APPROVED — mode: gate
  - `cd cli && bun test tests/unit/teamwork/herdr.test.ts` — pass (7 tests, 4 runs by the judge)
  - `cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts` — pass
  - `cd cli && umask 022 && bun test` — pass (820 pass, 1 skip, 0 fail)
  - scope: on target — herdr adapter, private server, fake herdr, --herdr-bin/--agent-cmd, herdr profile kind code; first judgment at 1d1ed5b APPROVE_WITH_REQUESTS (F1 major, F2–F6 minor), all fixed in 16f6b34
  - proof_classes: unit, integration
  - requirements: R5 met (herdr.test.ts hermetic conformance; live herdr 0.9.5 conformance ok:true and the exited-agent scenario as evidence)
  - rollback_point: 748dd81
  - requests: G1 herdr.ts:217 the signal handler's process.exit preempts an outer handler; G2 herdr.ts:238 a signal during the async finally can orphan the server; G3 herdr.ts:115 a send before the shell runs exec is untested; G4 fake-herdr:65 the 50 ms watcher poll may be slow on CI
  - proof_gaps: live herdr is evidence, not a proof; signal handling with an outer handler untested; judge: independent is testimony
  - judge: independent
  - judge_model: opus
  - judged_sha: 16f6b34a30bb634cf7f6c0ba986f2ab5cd8ae6c3

- 2026-12-14T05:26:34Z — phase `rex` — verdict: APPROVED — mode: gate
  - `cd cli && bun test tests/unit/teamwork/rex.test.ts` — pass (11 tests, 6 runs by the judge)
  - `cd cli && bun test tests/unit/runtime/registry.test.ts tests/unit/cli.test.ts` — pass (15)
  - `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh` — pass (831 pass, 1 skip, 0 fail; 23 valid)
  - scope: on target — rex adapter, one rex session per agent, fake rex, --rex-bin, rex profile kind code; first judgment at 3afd17f APPROVE_WITH_REQUESTS (R1 major, R2–R6 minor), all fixed in a9387ce; 10 mutations (7 by the coordinator, 3 by the judge) each fail a test
  - proof_classes: unit, integration
  - requirements: R6 met (rex.test.ts hermetic conformance; live rex conformance ok:true, the exited-agent, one-line and timeout scenarios as evidence)
  - rollback_point: bb011fc
  - requests: H1 rex.ts killLabel kills every session with label zhrn-<name>-<session>; rex allows duplicate labels, so a second controller reusing an explicit session id can lose its session when one rex new fails
  - proof_gaps: live rex is evidence, not a proof; judge: independent is testimony
  - judge: independent
  - judge_model: opus
  - judged_sha: a9387ceaf6227ae3508625ffd117635f9fa99855

- 2026-12-14T06:11:11Z — phase `profile` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/runtime tests/unit/cli.test.ts` — pass (judge, 76 with teamwork)
  - `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh` — pass (839 pass, 1 skip, 0 fail; deterministic 45fbf4db; 23 valid)
  - scope: on target — check full #1 at 78b5671 REQUEST_CHANGES (F1–F5), fixed in 7bb5ef1; #2 at 02010b7 APPROVE_WITH_REQUESTS (N1–N5, R4), fixed in 0f1692b; delta re-check at 0f1692b APPROVE_WITH_REQUESTS (D1, D4), fixed in 1151a91; re-gate at 368d5de APPROVED; profile APPROVED in every full review; R4 resolved (teamwork.md names only profile ops); help lists runtime detect; dispatch test for every --runtime value
  - proof_classes: output, unit, integration
  - requirements: R1 met | R2 met | R3 met (registry dispatch test) | R4 met (greps + validate-skills)
  - rollback_point: b15f959
  - requests: D5 the typed-line cap is undocumented in the playbook and profile
  - proof_gaps: judge: independent is testimony; CODEX_SESSION_ID not live-verified; codex-under-T3 environment unobserved
  - judge: independent
  - judge_model: opus
  - judged_sha: 368d5de6e1cbc20462d8e3fd63eaccea885e0f96

- 2026-12-14T06:11:11Z — phase `herdr` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/teamwork/herdr.test.ts` — pass (10)
  - `cd cli && bun run src/cli.ts teamwork conformance --runtime herdr` — pass (live herdr 0.9.5, ok:true under SHELL=bash and SHELL=zsh)
  - scope: on target — check full #1 at 78b5671 REQUEST_CHANGES (F1–F5), fixed in 7bb5ef1; #2 at 02010b7 APPROVE_WITH_REQUESTS (N1–N5, R4), fixed in 0f1692b; delta re-check at 0f1692b APPROVE_WITH_REQUESTS (D1, D4), fixed in 1151a91; re-gate at 368d5de APPROVED; one typed line (control characters flattened, over-limit refused before any pane opens), panes on plain sh with HISTFILE=/dev/null; mutations killed in each round (6, 10, 10 of 11, 3)
  - proof_classes: output, unit, integration
  - requirements: R5 met (hermetic conformance; live conformance and history counts as evidence)
  - rollback_point: b15f959
  - requests: G1 herdr.ts signal handler's process.exit preempts an outer handler; G2–G4 from the gate; D2 the agent inherits HISTFILE=/dev/null and loses ENV; D3 the agent's SHELL comes from process.env, not baseEnv
  - proof_gaps: live herdr is evidence, not a proof; macOS 1023-byte limit and /bin/sh history behaviour unverified; fake-herdr pane-env records the client env; judge: independent is testimony
  - judge: independent
  - judge_model: opus
  - judged_sha: 368d5de6e1cbc20462d8e3fd63eaccea885e0f96

- 2026-12-14T06:11:11Z — phase `rex` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/teamwork/rex.test.ts` — pass (15)
  - `cd cli && bun run src/cli.ts teamwork conformance --runtime rex` — pass (live rex, ok:true, rex ls empty after)
  - `bash -c 'umask 022 && bash scripts/ci/test-zhrn-ts.sh' && bash scripts/ci/validate-skills.sh` — pass (839 pass, 1 skip, 0 fail; 23 valid)
  - scope: on target — check full #1 at 78b5671 REQUEST_CHANGES (F1–F5), fixed in 7bb5ef1; #2 at 02010b7 APPROVE_WITH_REQUESTS (N1–N5, R4), fixed in 0f1692b; delta re-check at 0f1692b APPROVE_WITH_REQUESTS (D1, D4), fixed in 1151a91; re-gate at 368d5de APPROVED; SIGINT/SIGTERM cleanup (exit 130/143, live and in-flight sessions), spawn prompt flattened, over-limit send refused
  - proof_classes: output, unit, integration
  - requirements: R6 met (hermetic conformance; live conformance, signal and limit probes as evidence)
  - rollback_point: b15f959
  - requests: H1 killLabel kills every session with a reused label; G1 withRexSignalCleanup's process.exit preempts outer handlers
  - proof_gaps: live rex is evidence, not a proof; macOS limit unverified; judge: independent is testimony
  - judge: independent
  - judge_model: opus
  - judged_sha: 368d5de6e1cbc20462d8e3fd63eaccea885e0f96

## Current State and Next Action
- active_phase: rex
- lifecycle_status: in-progress
- blockers: none
- open_items: requests carried past close: G1–G4, D2, D3 (herdr); H1, G1 (rex); D5 (profile); the owner's history files hold ZHRN_STUB_SESSION lines from runs before 0f1692b (~/.bash_history 29, ~/.zsh_history 2); the owner decides on them
- exact_next_action: zhrn plan close
