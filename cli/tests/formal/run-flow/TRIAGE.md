# Run flow: a run until live

No source file has this name. `flow.tlats` runs the rules of `contract.ts` (row in `plan-contract/TRIAGE.md`) and `flow.fc.ts` the verbs of `verbs.ts` (row in `plan-verbs/TRIAGE.md`). Both check spec PR 4 R10: no commit but the approved one is deployed, and nothing closes before the live check. "Approved" means what the code means: the last deploy yes and the last accept yes, both for the Goal as it is now.

## Gaps in the code, found and not fixed

The two promises hold as the run contract states them (`run-contract` R5: "a last live answer that is a yes"; `may-deploy` refuses "while a live no stands"). Read more strictly, they do not. Each repro starts from a locked plan `until live` with roles `owner client`, both yes answers given; `$S` is the approved commit. All were run with the real verbs.

- **redeploy-unchecked** (TLA-ts): a second deploy is not checked before the close. After a live yes, `zhrn plan may-deploy --sha $S` exits 0 again, for any commit with the approved code, and `zhrn plan close` exits 0 with no new check. It does so even after `zhrn plan answer deploy yes --by owner --sha $S`, when `zhrn plan next` prints `waiting for live`; `zhrn plan guard` accepts the result. `closeProblem` reads the last live answer only. Asking also that it came after the last deploy yes, as `liveSinceDeploy` does, closes the second case and not the first, since no line records a deploy. The stricter invariant fails after 10 steps: add `let fresh = true`, false in `deploy` and true in `finishLive`, and check `!ended || fresh`.
- **retry-clears-no** (review): a failed live check stops `may-deploy` only until a check passes. The agent can run `zhrn plan answer live` again with a check that passes, and then deploy and close on the first deploy yes. `handoff.md` § Runs Until Live says that the next deploy after a no needs a new deploy yes.
- **version-read-once** (review): `answer live` asks for the running version before the check and not after it, so a version that changes during the check still gets the yes.
- **gate-not-asked** (reading): `zhrn plan may-deploy` exits 0 while a phase is not judged. `close` still refuses such a plan.
- **stale-gate** (known before; spec PR 8): code that changed after the last gate is deployed and closed once both people say yes to the new commit. No verb compares the commit the judge saw with the approved one.

When one is fixed, add its promise to `flow.tlats` and to the reference in `flow.props.ts`, and take it out of this list and of `verify-run-flow`.
