# pr state

## Sub-features
- `zstack-cli pr state PR [PR...]`: one `gh pr view PR --json number,state,headRefOid,statusCheckRollup,updatedAt` per argument, run in parallel. Each PR prints one tab-separated row: `NUMBER STATE HEAD_SHA PASS FAIL PENDING UPDATED_AT`, or `ARG ERROR MESSAGE`. Each check counts once, by its latest run.

- `zstack-cli pr may-merge PR --plan SLUG [--fix]`: prints the head's commit id (rc 0) when the plan at that head goes to a merge and holds an independent full verdict on it, CI is green and the judged proofs hold the app verify and the formal checks; else one `refused:` line per missing check (rc 1). `--fix`, for the PR of a fix a run needed, leaves out the last two and refuses a plan `until: live`.

## How to get to it (user POV)
The autonomous-run playbook polls open PRs with it to decide whether to wait, fix or land.

## Driving it with zstack-cli
A fake `gh` first on PATH is the production boundary: no network and no real PR. The fake logs its argv and prints a JSON body. For PR 404 it exits 1 with a GraphQL error on stderr.
```bash
PATH=$work/fakegh:$PATH zstack-cli pr state 7       # rc 0; "7	OPEN	1111…1111	1	0	1	2026-12-12T00:00:00Z"
PATH=$work/fakegh:$PATH zstack-cli pr state 7 404   # rc 1; the row above, then "404	ERROR	GraphQL: Could not resolve to a PullRequest with the number of 404."
grep -c '^pr view 404 --json number,state,headRefOid,statusCheckRollup,updatedAt$' $work/fakegh/calls.log   # "1"
```
The fake's rollup is two runs of `ci/build` (FAILURE, then a later SUCCESS) and one PENDING `lint` context. The rerun counts once, so the row reads pass 1, fail 0, pending 1.

`may-merge` needs a gated plan and a PR head git has: `bash scripts/ci/test-autonomous-run.sh --merge` builds one, tries all four checks present and each one missing.

## Gotchas
- With no `gh` on PATH the row is `ERROR gh: command not found`, rc 1 (pinned in `cli/tests/unit/pr/pr.test.ts`). It is not a usage error.
- The fake must print a JSON object at rc 0. Anything else becomes an `invalid JSON from gh` ERROR row.
- Never point it at a real `gh`: that calls GitHub with the user's token.
