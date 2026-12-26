# Run flow: a run until live

No source file has this name. `flow.tlats` runs the rules of `contract.ts` (row in `plan-contract/TRIAGE.md`) and `flow.fc.ts` the verbs of `verbs.ts` (row in `plan-verbs/TRIAGE.md`). Both check spec PR 4 R10: no commit but the approved one is deployed, and nothing closes before the live check. "Approved" means what the code means: the last deploy yes and the last accept yes, both for the Goal as it is now.

## Gaps in the code, found and not fixed

The two promises hold as the run contract states them (`run-contract` R5: "a last live answer that is a yes"). Read more strictly, they do not. Each repro starts from a locked plan `until live` with roles `owner client`; `$S` is the approved commit.

- **redeploy-unchecked** (TLA-ts; confirmed with the real verbs, git and guard): a second deploy is not checked before the close. After a live yes, `zhrn plan answer deploy yes --by owner --sha $S` makes `zhrn plan next` print `waiting for live`, but `zhrn plan close` exits 0 and `zhrn plan guard` accepts it. `closeProblem` reads the last live answer and not whether it came after the last deploy yes, as `liveSinceDeploy` in `verbs.ts` does. No verb asks which commit runs at the close either. The stricter invariant fails after 10 steps: add `let fresh = true`, false in `deploy` and true in `finishLive`, and check `!ended || fresh`.
- **gate-not-asked** (reading, confirmed with the real verbs): `zhrn plan may-deploy` exits 0 while a phase is not judged. `close` still refuses such a plan.
- **stale-gate** (known before; spec PR 8): code that changed after the last gate is deployed and closed once both people say yes to the new commit. No verb compares the commit the judge saw with the approved one.

When one is fixed, add its promise to `flow.tlats` and to the reference in `flow.props.ts`, and take it out of this list and of `verify-run-flow`.
