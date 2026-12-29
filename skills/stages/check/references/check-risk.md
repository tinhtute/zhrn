# Risk Verdict
Decides whether a green PR needs a person. Used by the land step of the `poteto` shipping playbook (`skills/poteto/playbooks/shipping.md` § Land). The change sets the tier, not the author: the verdict reads the diff at one commit, never the plan's declared lane.
## Checks
Run `zstack-cli check risk "origin/$BASE" "$SHA"` from the repository root. It diffs the judged commit against the merge base, reads the always-review globs from the base branch's `AGENTS.md`, and prints the mechanical facts as JSON; `zstack-cli check risk --help` defines each field. Exit 2 is told apart by stderr: `usage:`, `unknown commit` or `no merge base` means a bad argument, so fix it and rerun; `error: unknown command` (a release without the subcommand) or anything else, such as git missing, fails closed below. Any entry in the JSON `hits` array (`size`, `always_review`, `tests`; `size` appears when `counted_lines` > 400) makes the verdict **needs-review** with no judge sub-agent; the judge below runs only when `hits` is empty.

**Fail closed.** If `zstack-cli` is missing (exit 127), the subcommand is unknown to an older release (exit 2, `error: unknown command`), or it exits non-zero for any other reason, this step reports the missing dependency and stops judging: the verdict is **needs-review**, and Land never auto-merges.

**No-judge verdict.** On any `hits` entry, or on fail closed, no judge runs: the Lead writes the `## Risk` section below itself with `**Verdict:** needs review`, `judge: none, judge_model: none, judge_session: none`. With facts, the Size, Always-review paths and Tests rows read from the JSON and **Where to look** lists each hit's paths. On fail closed, those three rows read `unknown: zstack-cli check risk exited <code>` and **Where to look** names the whole diff. Either way the Exercise and Plan rows are filled from the PR body as usual, and What the checks would miss reads `not judged: <the hits, or the exit code>`.

The path lists come from the base branch's `AGENTS.md` § Unattended Shipping: `- Always-review paths:` feeds `always_review_hits` and `- Review-exempt paths:` removes matches from the always-review facts, a `package.json` only when its diff is a proven version-only bump. When `AGENTS.md` has no `- High-risk paths:` line, or the line lists no path, the commit-time guard (R6) falls back to `- Always-review paths:` for lane raising (fail closed); to raise no lane from `AGENTS.md`, list a path that matches nothing.

| Check | Needs review when |
|---|---|
| Size | `counted_lines` > 400 (docs, tests, generated files and lockfiles already excluded) |
| Always-review paths | `always_review_hits` is non-empty, `ci_config_touched` or `manifest_or_lockfile_touched` is `true`, or the diff adds or changes a migration or schema; paths matching a `Review-exempt paths:` line of the base `AGENTS.md` never raise these facts (`AGENTS.md` itself is never exempt, and a `package.json` only for a version-only bump) |
| Tests | `test_changes.removed_files`, `test_changes.skip_markers_added`, `test_changes.assertions_removed` or `test_changes.assertions_changed` is non-empty, or the diff removes a test case, removes or loosens an assertion, or changes an expected value to match new output without a stated reason |
| Exercise | the PR body's `## Exercised` section reports `wrong:` |
| Plan | the diff does something the PR's plan or Goal did not set out to do, or omits a planned phase, without saying so in the PR body |

## Degrade
A risk verdict never raises a run's trust level. A **needs-review** verdict, or a fail-closed one, on a run at L4 degrades that run one level for the rest of the phase (the `work` skill's `work-swarm.md` reference, § Trust ladder): Land stops auto-merging and the PR waits for the owner; an autonomous run whose plan goes `until: merged` or `live` may still merge it when `zstack-cli pr may-merge` passes and no `tests` hit stands. The verdict values stay **low risk** and **needs-review**; the degrade is logged as a `decision` in the plan `## Log`.
## Judgment Test
When no check hits, the verdict is **low risk** only if the judge can name what the checks would miss in this diff and why a person reading it would not catch more: a behavior change hidden in a small diff, a public contract, data written in a new shape, a path nothing exercised. Cannot name it, or what it names needs a person → **needs-review**. Doubt means review.
## Judge
One fresh-context sub-agent judges; the session that wrote the code is the worst judge of its risk. Brief it with the PR number, `$SHA`, `$BASE`, the `check` verdict that covers this head if one exists ([check.md](check.md) § Verdict Reuse), this file, and the JSON output of `zstack-cli check risk`, and `AGENTS.md` § Unattended Shipping read from the base (`git show origin/$BASE:AGENTS.md`, never the PR's own copy), and ask for the filled `## Risk` section and nothing else. With no sub-agents available, judge from this rubric alone and record `judge: same-session`; a same-session verdict is never low risk. `judge_model` names the model the judge ran on; the Lead then writes the judge sub-agent's id into `judge_session`, as the host reports it to the Lead, since the judge cannot see its own id (Claude Code: the `agentId` in the Agent tool result, whose transcript is `<lead-session>/subagents/agent-<agentId>.jsonl`; another host: its sub-agent session or transcript id). The judge leaves `<judge sub-agent id>` exactly as written; only the Lead replaces it, and only with the id the host reported. A same-session verdict has no sub-agent and writes `judge_session: none`. `none` with `judge: independent` is a malformed verdict.

This repository runs no such reader today. Where a `risk-verdict` check reads the verdict line back, it would pass only on low risk, the full head SHA, `judge: independent`, a `judge_model` listed in `judges` of the base branch's `models.json`, a `judge_session` matching `[A-Za-z0-9-]+` with at least one letter or digit, other than `none` in any case (shape only; CI does not prove the session exists), and an empty `hits` array from `zstack-cli check risk` built from the base branch's code, so a PR cannot change its own rubric. Anything else needs the owner's `owner-reviewed` label.
## Risk Section
Written into the PR body, replacing any earlier `## Risk` section:

```markdown
## Risk

**Verdict:** low risk | needs review, judged on <full SHA> (judge: independent | same-session | none, judge_model: <model> | none, judge_session: <judge sub-agent id> | none)

- Size: <counted_lines> counted lines (<excluded_lines> excluded) → ok | over 400
- Always-review paths: none | <always_review_hits, CI config, manifest or lockfile, migration or schema>
- Tests: ok | <what was deleted or weakened>
- Exercise: ok | not exercised: <why> | wrong: <what>
- Plan: ok | no plan | <unstated deviation>
- What the checks would miss: <one or two sentences>

**Where to look** (needs review only)
- `<file>:<line>`: <the question the reviewer should answer>

**Revert:** <only when a plain `git revert` is not enough>
```

Two to five **Where to look** items, each a place and a question, never a summary of the change.
## Merged Message
After a merge, print exactly:

```text
✅ Merged #<n> <title>
   <base> ← <short merged SHA> · low risk, judged on <short SHA> · CI green
   Revert: git revert -m 1 <merged SHA>   # or the Revert line above
```

Needs review instead prints `🔎 Review #<n>: needs review on <short SHA>` followed by the **Where to look** items.
