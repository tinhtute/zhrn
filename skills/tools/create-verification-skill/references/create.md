# Create
Write the verify skill for an agent that reads it cold, mid-task, and has never seen the app.

## 1. Interview the repo
Answer each question from the codebase. Ask the owner only what the code cannot show.

| Question | Look at | Decides |
|---|---|---|
| Surface: what does the user touch? | routes, CLI entrypoints, UI, API specs | the primary surface; note the others |
| Run: how does it start locally? | manifest scripts, Makefile, README quickstart, `AGENTS.md` § Exercise, compose files | Launch, ports, env, seed data, auth |
| Drive: how can an agent operate it? | existing Playwright/Cypress specs, expect scripts, curl-able endpoints, debug ports | the harness: reuse one, else browser/CDP, tmux/PTY or HTTP |
| Observe: what proves a result? | responses, stored state, logs, exit codes, screenshots | Evidence |
| Isolate: can two instances run side by side? | ports, data dirs, profiles | whether the skill refuses an instance it did not start |

Fix a checkout that does not build or start before you generate, or report precisely why it does not. The skill may create a missing asset that blocks startup but is irrelevant to the surface, provided it marks the asset as scaffolding and removes it in cleanup.

## 2. Write SKILL.md
Frontmatter: `name: verify-<app>`; a `description` under 200 characters naming the app, the surface and when to use it; `metadata.version: "0.1.0"` and `metadata.internal: "true"`, so `npx skills add` never ships it. End the body with a `Defer to:` line. Backtick only skills under the project's `.claude/skills/`, since zstack-cli's `scripts/ci/validate-skill.sh` resolves backticked names there; name a global skill such as check in plain text.

Each section encodes steps 2–6 of the installed `check` skill's `references/check-exercise.md` for this app, using real commands and handles from this repo:

| Section | Holds | Right when |
|---|---|---|
| Launch | start command, readiness signal, teardown | it reaches a usable state from an empty data dir. For a short-lived CLI, Launch means build once, then run each drive in its own sandbox |
| Doctor | one read-only check | it tells this run's instance and build apart from a stale or foreign one |
| Drive | how to run a feature file's recipe | it uses stable handles (ARIA names, data attributes, prompt strings, routes), never coordinates |
| Evidence | what to capture and where | the location is outside the work tree, e.g. `${XDG_STATE_HOME:-$HOME/.local/state}/verify-<app>/<run-id>/`; a throwaway run sets `XDG_STATE_HOME` |
| Cleanup | how to stop what the run started | it stops by PID or process group (forking launchers such as `npm start` leave children behind), and never removes evidence |
| Helpers | each script and its invocation | every script is executable and the body shows how to call it |

## 3. Seed features/
Write the README index and the top 3–5 user-facing features, taken from routes, commands, menus or docs, following [feature-map.md](feature-map.md). When a journey needs a precondition the seed data lacks, the journey fails and the reason goes under `Gotchas`. Do not weaken the journey to make it pass.

## 4. Prove it
1. Run the generated skill once: launch, doctor, drive one mapped feature, capture evidence, clean up.
2. Confirm the evidence is still at its location after cleanup.
3. After each failed attempt, run the generated cleanup before retrying.

If you proved it in a stand-in (a container instead of a VM, a local stack instead of a remote one), list every setup step that the real target will not get.

## 5. Hand over
Report:
- the skill path and its feature files
- the proof commands with what you observed
- the evidence path
- anything left as `needs` or `draft`

Offer `maintain` for upkeep.
