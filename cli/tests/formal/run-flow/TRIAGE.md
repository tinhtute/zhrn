# Run flow: a run until live

No source file has this name. `flow.tlats` runs the rules of `contract.ts` (row in `plan-contract/TRIAGE.md`) and `flow.fc.ts` the verbs of `verbs.ts` (row in `plan-verbs/TRIAGE.md`). Both check spec PR 4 R10: no commit but the approved one is deployed, and nothing closes before the live check. "Approved" means what the code means: the last deploy yes and the last accept yes, both for the Goal as it is now, on a plan whose phases are judged. One deploy yes lets one deploy go, and the live check that backs a close came after it, with no failed one since.

## Gaps in the code, found and not fixed

- **stale-gate** (known before; spec PR 8): code that changed after the last gate is deployed and closed once both people say yes to the new commit. No verb compares the commit the judge saw with the approved one. When it is fixed, add its promise to `flow.tlats` and to the reference in `flow.props.ts`, and take it out of this list and of `verify-run-flow`.
- **raised-lane-gate** (review of `one-deploy-yes`): on a plan of a lower lane whose branch changes an always-review path, `zhrn plan gate` takes a same-session verdict and `zhrn plan next` suggests one, and the guard, which raises the lane by path, refuses that line for good. Repro: `- High-risk paths: core/**` in `AGENTS.md` on the default branch, a change to `core/a`, `lane: normal`. The verb would have to read the range the guard reads.

Fixed under plan `one-deploy-yes`, each with a repro that failed before in `cli/tests/unit/plan/deploy-yes.test.ts`: redeploy-unchecked, retry-clears-no, version-read-once, gate-not-asked, and three that the `autonomous-run` playbook met: gate-against-guard (mode full and a high-risk plan), ready-made-yes, failed-deploy.
