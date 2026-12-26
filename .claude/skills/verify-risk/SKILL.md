---
name: verify-risk
description: "Formal checks for `zhrn check risk` and the AGENTS.md path lists: what each one proves and what a failure means. Use after a change to cli/src/check/risk.ts or cli/src/paths, or to audit them."
metadata:
  version: "0.1.0"
  internal: "true"
---

# Verify risk

A formal verify skill: it binds the risk facts and the path-list parser to checks that must pass on the real code and fail on a broken copy. It does not launch `zhrn`; to drive the CLI, use the project's app verify skill, `verify-zhrn`.

## Scope

A changed path that matches one of these globs needs the checks below. The same globs are in `.claude/rules/risk.md` and in the `risk` entry of `.monows/proof-policy.json`.

```text globs
cli/src/check/risk.ts
cli/src/paths/**
cli/tests/formal/check-risk/**
cli/tests/formal/paths-index/**
cli/tests/formal/_lib/**
scripts/ci/test-formal-pilot.sh
```

## Checks

Run from the repository root, after `bun install` in `cli/`. The first must pass; the second runs broken copies of `risk.ts` and must report a violation.

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts
```

`zhrn check formal` prints only the last lines. To see every check, run the command after `--` alone.

## What is proven

The source of each promise is the text of `zhrn check risk --help` and `skills/stages/check/references/check-risk.md`. Every check runs the real code on sampled input; the `risk.ts` ones build a git repository per case.

| Behavior | Check |
|---|---|
| a changed path that the base's `AGENTS.md` guards, CI config, a manifest or a lockfile is always shown; `AGENTS.md` and the proof policy can never be exempted | `check-risk/facts.fc.ts` (`guardedPathsShow`) |
| a change cannot excuse itself: its own `AGENTS.md` and `.gitattributes` decide nothing | `check-risk/facts.fc.ts` (all three, with the tricks `dropLists`, `exemptAll`, `hideDiff`) |
| every changed line is counted or listed as excluded, and more than 400 counted lines is a hit | `check-risk/facts.fc.ts` (`everyLineCounts`) |
| a deleted test file, an added skip marker and a removed or changed assertion are always shown | `check-risk/facts.fc.ts` (`weakerTestsShow`) |
| an exempt `package.json` stays exempt only when its version goes up and nothing else changes | `check-risk/risk.fc.ts` (`exemptIffUp`) |
| a glob the matcher refuses stops `check risk` with exit 2 instead of printing facts | `check-risk/risk.fc.ts` (`refusedGlobExits2`) |
| a glob whose meaning depends on the machine is refused, never read as "not listed" | `paths-index/index.fc.ts` (`refusesLibc`) |
| an escaped path matches only itself, `dir/*` covers exactly the paths under `dir/` | `paths-index/index.fc.ts` |
| the three path lists hold exactly the items `AGENTS.md` writes at column 0 | `paths-index/index.fc.ts` (`pathLists`) |

## Limits

- Sampled means a fixed seed and 40 to 2000 runs, not every input. `facts.fc.ts` changes at most three files besides `AGENTS.md` and `.gitattributes`, all plain text.
- Not covered here: binary and encoded files, text conversion, renames, mode changes, file names that decode to the same string, and a git command that fails. `cli/tests/unit/check/risk.test.ts` has an example of each.
- The skip and assertion patterns are sampled with one spelling each (`it.skip(`, `expect(`). The golden files in `cli/tests/fixtures/check` hold the others.
- Agreement of the glob port with bash itself is not checked: see `cli/tests/formal/paths-index/TRIAGE.md`.
- The facts are not the verdict. What a judge does with an empty `hits` array is outside these checks.

## When a check fails

1. The pass check fails: read the `[violation]` line. It names the property and the smallest failing change.
2. The code is wrong: fix the code. The rule changed on purpose: the owner decides the new property. Never lower a run count, narrow an input or drop a property to get a pass.
3. The violation check passes or errors: one broken copy is no longer caught, or its source text moved. Repair that line of `facts_broken.fc.ts`.

## Keep it honest

`bash scripts/ci/test-formal-domain.sh` takes a mode and the domain name:
- `--clean risk` runs both checks.
- `--broken risk` applies `broken.json` to a scratch copy of the tree, where the path lists are read from the change's own `AGENTS.md`, and requires the pass check to fail there with the violation `broken.json` names, not with a crash.
- `--record risk` requires this file, the rule file and the policy entry to name the same globs and commands.

To add a check, follow `cli/tests/formal/_lib/CONVENTIONS.md`.

Defer to: `verify-zhrn` (driving the CLI in a sandbox); the check stage (`skills/stages/check/`) for when to run and how to report.
