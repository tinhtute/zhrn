---
name: verify-installer
description: "Formal checks for the zhrn installer: what each one proves and what a failure means. Use after a change to cli/src/installer, transaction or projection, or to audit those checks."
metadata:
  version: "0.1.0"
  internal: "true"
---

# Verify installer

A formal verify skill: it binds the installer code to checks that must pass on the real code and fail on a broken copy. It does not launch `zhrn`; to drive the CLI, use the project's app verify skill, `verify-zhrn`.

## Scope

A changed path that matches one of these globs needs the checks below. The same globs are in `.claude/rules/installer.md` and in the `installer` entry of `.monows/proof-policy.json`.

```text globs
cli/src/installer/**
cli/src/transaction/**
cli/src/projection/**
cli/tests/formal/installer-*/**
cli/tests/formal/transaction-plan/**
cli/tests/formal/projection-documents/**
cli/tests/formal/_lib/**
scripts/ci/test-formal-pilot.sh
```

## Checks

Run from the repository root, after `bun install` in `cli/`. The first must pass; the second runs a broken uninstall and must report a violation.

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts
bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan
```

`zhrn check formal` prints only the last lines. To see every check, run the command after `--` alone.

## What is proven

| Behavior | Check | Reach |
|---|---|---|
| install, then uninstall, gives back every pre-existing file byte for byte and leaves nothing behind | `installer-uninstall/roundtrip.fc.ts` | real code and file system, sampled |
| uninstall keeps a line the user added | `installer-uninstall/roundtrip.fc.ts` (`keepsEdits`) | real code and file system, sampled |
| files from before the first install come back byte for byte after any sequence of install, update and uninstall that ends in uninstall | `installer-uninstall/preserved.fc.ts` | real code and file system, sampled |
| when `WORKFLOW.md` or `PROJECT.md` is edited or deleted in between, the user's original stays at its path or in the saved copy after every step | `installer-uninstall/edits.fc.ts` | real code and file system, sampled |
| a second install, and an update after install, change nothing | `installer-install/`, `installer-update/` | real code and file system, sampled |
| retirement removes or restores only unchanged files | `installer-retirement/` | real code and file system, sampled |
| the manifest, ledger, saved names, registry, consumer files and legacy markers keep their format | `installer-manifest/`, `installer-ownership/`, `installer-paths/`, `installer-registry/`, `installer-consumer/`, `installer-legacy/` | real code, sampled |
| the text outside the managed block of `AGENTS.md` survives | `projection-documents/` | real code, sampled |
| a failed transaction puts files and directories back | `transaction-plan/plan.fc.ts` | real code and file system, sampled |
| the CI template never touches bytes zhrn did not write | `installer-ci-template/template.tlats` | extracted real code with stubs, exhaustive to 4 steps |
| one mutation at a time; a dead holder's lock is taken over | `transaction-plan/lock.tlats` | **hand-written model**, exhaustive over three processes |

## Limits

- The lock model of `transaction-plan` is hand-written: it restates the rules of `cli/src/transaction/plan.ts` and does not read them. The third command names that file and its digest, so any change to it makes the check stale (`formal: spec error (stale: …)`). Then compare `lock.tlats` with `acquireLock`, `deadOwner` and `releaseLock`, run `cd cli && bun test tests/unit/transaction`, and put the digest the check prints in this file, the rule file and the policy entry. The digest shows that the file is the one last compared, not that somebody read it.
- Sampled means a fixed seed and 30 to 200 runs, not every input.
- `cli/src/installer/check.ts` has no formal check; its reason is in `cli/tests/formal/installer-check/TRIAGE.md`.
- Open defect `update-uninstalled`: `zhrn update` overwrites a `WORKFLOW.md` zhrn does not manage and saves no copy. The two sequence checks skip that step, so they stay green with the defect there; the repro is in `cli/tests/formal/installer-uninstall/TRIAGE.md`.

## When a check fails

1. The pass check fails: read the `[violation]` line. It names the property and the smallest failing input.
2. The code is wrong: fix the code. The rule changed on purpose: the owner decides the new property. Never lower a run count, narrow an input or drop a property to get a pass.
3. The violation check passes or errors: the broken variant no longer breaks what the property protects. Repair the mutation in `roundtrip_broken.fc.ts`.

## Keep it honest

`bash scripts/ci/test-formal-domain.sh` takes a mode and the domain name:
- `--clean installer` runs both checks.
- `--broken installer` applies `broken.json` to a scratch copy of the tree, where uninstall no longer restores a pre-existing file, and requires the pass check to fail there with the violation `broken.json` names, not with a crash.
- `--record installer` requires this file, the rule file and the policy entry to name the same globs and commands, and a check to name the source of each hand-written model (its `Restates by hand:` line) with a digest.

To add a check, follow `cli/tests/formal/_lib/CONVENTIONS.md`.

Defer to: `verify-zhrn` (driving the CLI in a sandbox); the check stage (`skills/stages/check/`) for when to run and how to report.
