---
name: create-verification-skill
description: "Generate or maintain a project verify-* skill that launches and drives the real app with evidence. Use for \"make a verify skill\", \"audit the verify skill\", or check's no way to run it."
argument-hint: "[create | maintain]"
metadata:
  version: "0.2.0"
---

# Create Verification Skill

## Outcome Contract
- Outcome: the project has one maintained skill that drives its real app the way a user does, so `check`'s exercise step never guesses how to run it.
- Done when: the verify skill has been run end to end once (launch, doctor, one mapped feature, cleanup) and its evidence still exists afterwards.
- Evidence: the proof run's commands and observations, and the evidence path.
- Authorization: writes only inside the verify skill's directory, uncommitted for the owner to review.

## Modes
| Mode | When | Read |
|---|---|---|
| `create` (default) | no `verify-*` skill in the project | [references/create.md](references/create.md) |
| `maintain` | a `verify-*` skill exists; "audit", "is the verify skill still right" | [references/maintain.md](references/maintain.md) |

Several `verify-*` skills in `maintain` → ask which one.

## Output
```text
.claude/skills/verify-<app>/      # or the host's project skill directory
  SKILL.md        Launch, Doctor, Drive, Evidence, Cleanup, Helpers
  features/       README.md index + one file per user-facing feature
  scripts/        optional; executable, invocation shown in SKILL.md
```
`<app>`: the primary manifest's project name, else the repository directory name, kebab-case. Write `features/` in the shape of [references/feature-map.md](references/feature-map.md).

## Judgment calls
- A launch that is not in the repo or from the owner is a guess, and a skill built on a guess teaches wrong steps: stop with `needs <action>`.
- The skill is a draft until its own instructions have run once. Report `draft: <what failed>`, not done.
- Evidence outlives cleanup and stays out of the work tree, so proof never dirties `git status`.

Defer to: `check` (when to exercise and how to report it), `onboard` (full consumer setup), `git` (committing the generated skill).
