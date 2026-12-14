---
name: create-verify
description: "Generate or maintain a project-local verify-<app> skill that launches and drives the real app with evidence. Use for create-verify, \"make a verify skill\", or when check finds no way to run it."
argument-hint: "[create | maintain]"
metadata:
  version: "0.1.0"
---

# Create or maintain a verify skill

Give a project one scripted way to prove behavior: launch the real app, drive a feature the way a user does, and keep the evidence. The output is a project-local skill, `.claude/skills/verify-<app>/` (another host: its project skill directory), read cold mid-task by an agent that has never seen the app. The `check` skill's `check-exercise.md` uses it as the first recipe.

Mode: `create` (default) when the project has no `verify-*` skill; `maintain` when it has one. Several `verify-*` skills and `maintain` → ask which one.

## Create
### 1. Interview the repo, not the user
Answer from the codebase; ask only what you cannot observe:
- **Surface:** what the user touches (web UI, CLI/TUI, desktop, API, mobile, library). Several → pick the primary one and note the rest.
- **Run:** the repo's own start command (package scripts, Makefile, README quickstart, `AGENTS.md` § Exercise), ports, env vars, seed data, auth.
- **Drive:** existing harnesses first (Playwright/Cypress specs, expect scripts, curl-able endpoints, a debug port), then a generic recipe: browser/CDP for web and Electron, tmux/PTY for CLI/TUI, HTTP for services.
- **Observe:** screenshots, transcripts, response bodies, logs, exit codes, stored state.
- **Isolate:** whether two instances can run side by side (ports, data dirs, profiles). If not, the skill says so and refuses to drive an instance it did not start.

Never guess a launch. No start command in the repo and none the owner gives → stop with `needs <action>` and generate nothing. A checkout that does not build or start as-is: fix it, or report it precisely, before generating. A missing asset that blocks startup and is irrelevant to the surface may be created by the skill as marked verification scaffolding and removed in cleanup.
### 2. Write the skill
`.claude/skills/verify-<app>/SKILL.md`, `<app>` the project name from the primary manifest, else the repository directory name, in kebab-case. Frontmatter: `name: verify-<app>`, a `description` naming the app, the surface and when to use it, and `metadata` with `version: "0.1.0"` and `internal: "true"` (so `npx skills add` never ships it). End the body with a `Defer to:` line naming the `check` skill. Sections, every line grounded in the interview, no placeholders:
- **Launch:** the exact command and the readiness signal. Ready means usable from an empty data dir, migrations and seed data included, not merely a process that answers. A short-lived CLI: build once, then one isolated sandbox or PTY per drive. Include teardown.
- **Doctor:** one read-only check that the instance is worth driving: up, the build under test, the port or socket ours, auth valid. Run it first and after any failed drive; a failed doctor is `not exercised: <why>`, not a product failure.
- **Drive:** real selectors and commands from this repo. Stable handles (ARIA names, data attributes, prompt strings, routes) over coordinates and tab order. Point at `features/README.md`.
- **Evidence:** what to capture and where it goes: outside the work tree (it would dirty `git status`) and outside the scratch state cleanup removes, by default `${XDG_STATE_HOME:-$HOME/.local/state}/verify-<app>/<run-id>/`. Proof drives the real user path, not internal setters or test-only endpoints; captures the action and the resulting state; checks side effects (files, rows, messages). A dry-run or test mode skips only what you observed it skip.
- **Cleanup:** stop what the run started by PID or handle, never by process name. A launcher that forks (`npm start`, a shell wrapper) leaves its child running when only its PID dies: start it in its own process group and stop the group. Remove instances and scratch state, never the evidence.
- **Helpers:** every shipped script is executable, and the skill body shows its invocation.
### 3. Seed the feature map
`features/README.md` (baseline preconditions, driving conventions, proof rules, the index) plus one file for each of the top 3–5 user-facing features, from routes, commands, menus or docs. Shape: [references/feature-map.md](references/feature-map.md). A journey whose precondition the seed data lacks fails and records why under `Gotchas`; never weaken it to pass.
### 4. Prove it once
Run the generated skill end to end: launch, doctor, drive one mapped feature, capture evidence, clean up, then confirm the evidence still exists at its named location. Run the generated cleanup after every failed iteration too. A skill never executed is a draft: report it as `draft: <what failed>`, not done. Proved in a stand-in (a container for a VM, a local stack for a remote one) → list each setup step the real target will not get; those stay unverified.
### 5. Hand over
Print the skill path, the feature files, the proof command and the evidence path. Never commit; the owner reviews the new files. Offer `create-verify maintain` for upkeep.

## Maintain
Keep the skill and its map honest as the app changes. Edit only the verify skill's own directory; never product code. A mapped behavior the app no longer has is doc drift (fix the map) or a product regression (report it, never paper over it).
1. **Index:** read `features/README.md`, glob its siblings, fix missing, extra or dead entries.
2. **Source wave:** one read-only sub-agent (`scout` where installed) per feature file, run concurrently: how the feature works from source, likely drift with citations, one live recipe. They never drive the app or edit files.
3. **Reconcile:** every feature has a summary. Merge recipes into as few app states as practical; spot-check cited drift. A user-facing surface missing from the map needs a concrete source path before you add it.
4. **Live pass:** required even when source looks clean. You drive, following the skill's own Launch model. Drive every feature once. Doctor before the first drive and after any failure; evidence survives every cleanup; nothing a drive started outlives it. A feature is `unreachable` only with the concrete prerequisite and the route tried. Re-drive any harness fix before keeping it.
5. **Triage:** wrong user-POV text → fix the map; working behavior the harness cannot drive → fix the harness; broken app behavior → report it, keep it out of the edits.
6. **Outcome:** `clean` (all covered, no edits), `changed` (proven corrections left uncommitted for the owner), or `blocked: <why>`, with the features covered and each unreachable prerequisite.

Defer to: `check` (when and how to exercise a change, through `check-exercise.md`), `onboard` (full consumer setup), `git` (committing the generated skill).
