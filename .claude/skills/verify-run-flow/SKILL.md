---
name: verify-run-flow
description: "Formal checks for `zstack-cli plan` runs: approvals, deploy, live check and close. What each check proves and what a failure means. Use after a change to cli/src/plan, or to audit those checks."
metadata:
  version: "0.1.0"
  internal: "true"
---

# Verify run flow

A formal verify skill: it binds the plan code to checks that must pass on the real code and fail on a broken copy. It does not launch `zstack-cli`; to drive the CLI, use the project's app verify skill, `verify-zstack-cli`.

## Scope

A changed path that matches one of these globs needs the checks below. The same globs are in `.claude/rules/run-flow.md` and in the `run-flow` entry of `.monows/proof-policy.json`.

```text globs
cli/src/plan/**
cli/tests/formal/run-flow/**
cli/tests/formal/plan-*/**
cli/tests/formal/_lib/**
scripts/ci/test-formal-pilot.sh
```

## Checks

Run from the repository root, after `bun install` in `cli/`. The first must pass; the second runs broken copies of `verbs.ts` and must report a violation. The broken model is part of the first, which fails if that model passes.

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
```

`zstack-cli check formal` prints only the last lines. To see every check, run the command after `--` alone.

## What is proven

A run here goes until live: a deploy yes from one role, an accept yes from the other, the deploy, the live check, a roll back when it fails, the close. "Approved" means the last deploy yes and the last accept yes, both for the Goal as it is now, on code that differs in nothing but the plan's own file, in a plan whose phases are judged.

| Behavior | Check |
|---|---|
| `may-deploy` lets only approved code of a judged plan through; `--start` uses the deploy yes up, also when the deploy then fails, and nothing goes after a failed live check until the owner says yes to a deploy again | `run-flow/flow.tlats` (`onlyApprovedDeployed`), `run-flow/flow.fc.ts` |
| a plan closes only after a live check that came after the last deploy yes and the last deploy passed, with no failed one since that yes, for the Goal as it is now, on code that is still approved | `run-flow/flow.tlats` (`closedAfterLiveCheck`), `run-flow/flow.fc.ts` |
| code nobody judged is not deployed, checked live or closed, even when both people approve it | `run-flow/flow.tlats` (`onlyApprovedDeployed`, `closedAfterGate`), `run-flow/flow.fc.ts` |
| a plan closes only when its phase was judged | `run-flow/flow.tlats` (`closedAfterGate`), `run-flow/flow.fc.ts` |
| that judgment is on the phase's current proofs | `run-flow/flow.fc.ts` |
| nobody answers for another role | `run-flow/flow.tlats` (`typedForAnother`), `run-flow/flow.fc.ts` |
| a live yes needs a passing check on the version that runs before and after it, approvals that still stand when the check ends, and no other deploy, deploy answer or live answer in between (the deploy: `deploy-yes.test.ts`); a check that failed is not run again; a recheck that crashes leaves no old yes behind | `run-flow/flow.fc.ts` |
| an approved deploy and a finished run are not refused | `run-flow/flow.fc.ts` |
| block, contract, guard lane, merge, migration, model, trailer and the other verbs keep their own rules | the `plan-*` modules, one `TRIAGE.md` each |

`flow.tlats` is a model: it visits every order of steps within its bound, with the real answer, approval and close rules. `flow.fc.ts` samples 1000 runs of the real verbs with real files.

## Limits

- **The steps of `flow.tlats` are hand-written:** `deploy`, `startLive`, `finishLive` and `close` restate the order in which `verbs.ts` asks its rules, and stay green when the code changes there. `flow.fc.ts` covers that order on sampled runs. After a change to `refuseUnapproved`, `verbMayDeploy`, `verbLive` or `verbClose`, compare the four by hand. No digest reminds you (`--synced`): `verbs.ts` changes in most plan changes, so a digest over it would be renewed without a look. The same holds for `plan-guard/repeat.tla`, which restates `repeatRefusal` and `phaseDone`.
- Bound of the model: one phase, one edit of the Goal, three commits, one live check at a time.
- `flow.fc.ts` has one plan with one phase, and samples: most of its runs are the right run with up to five steps put in. In it, git, the version command and the live check are faked. `cli/tests/unit/plan/stop.test.ts` runs them against a real repository.
- An answer is a declaration: neither check, nor zstack-cli, knows who typed it. zstack-cli cannot stop a deploy that does not ask `may-deploy --start`, and records none.
- The guard on a hand-edited plan is not part of the run here; `plan-contract` checks the close rule it shares with `zstack-cli plan close`.

No gap found in the code is open (`cli/tests/formal/run-flow/TRIAGE.md` lists the fixed ones). The lane that a changed path raises is not part of the run here; `cli/tests/unit/plan/raised-lane.test.ts` covers it.

## When a check fails

1. The pass check fails: for `flow.fc.ts` read the `[violation]` line, the steps under it and the `cause:` line; for `flow.tlats` run `bash scripts/ci/test-formal-pilot.sh --only run-flow` and read the last state.
2. The code is wrong: fix the code. The rule changed on purpose: the owner decides the new property. Never lower a run count, narrow an input or drop a property to get a pass.
3. A broken variant passes or errors: it is no longer caught, or its source text moved. Repair that line of `flow_broken.fc.ts` or `flow_broken.tlats`.

## Keep it honest

`bash scripts/ci/test-formal-domain.sh` takes a mode and the domain name:
- `--clean run-flow` runs both checks.
- `--broken run-flow` applies `broken.json` to a scratch copy of the tree, where `closeProblem` no longer asks for the live yes, and requires the pass check to fail there with the violation `broken.json` names, not with a crash.
- `--record run-flow` requires this file, the rule file and the policy entry to name the same globs and commands.

To add a check, follow `cli/tests/formal/_lib/CONVENTIONS.md`.

Defer to: `verify-zstack-cli` (driving the CLI in a sandbox); the check stage (`skills/stages/check/`) for when to run and how to report.
