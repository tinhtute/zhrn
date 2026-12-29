# Notice
`playbooks/shipping.md` (landing steps), `refactoring.md`, `perf-issue.md`, `babysit.md` and `prototype.md` adapt poteto-mode playbooks from [michael-denyer/pstack-claude](https://github.com/michael-denyer/pstack-claude) (`903e7385382389806c59d6989b6274e24165082b`, release 0.9.101, MIT, Copyright (c) 2026 Lauren Tan and Copyright (c) 2026 Michael Denyer); the lead read the license and both copyright lines at that commit on 2026-12-18, the commit `7a319f3` records as the clone read on 2026-10-22.

`playbooks/hillclimb.md` and `pause-safely.md` adapt poteto-mode playbooks from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (v0.15.36, `6b03002`, MIT, Copyright 2026 Lauren Tan).

`skills/reason/how` adapts the `how` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (v0.15.36, `6b03002`, MIT, Copyright 2026 Lauren Tan); the recurrence rule in `skills/stages/retro/references/retro.md` step 3 and the session mining, confidence grades and draft rules in `skills/stages/retro/references/codify.md` adapt its `automate-me` skill (`ce649c0`, v0.15.42); the count thresholds and the artifact table there are ours.

`skills/reason/architect` adapts the `architect` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`2f87c85`, v0.15.43, MIT, Copyright 2026 Lauren Tan): trace every system, sketch two shapes, pick by one owner per state and the least a caller must know, and redesign when workarounds repeat; the opening line, the list of what a shape must satisfy and the sketch from caller usage come from `codebase-design` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, Copyright (c) 2026 Matt Pocock; commit not recorded), through the `twice` mode of our `think`; the output is ours.

`skills/tools/deslop` adapts the `deslop` skill from [cursor/plugins `cursor-team-kit/`](https://github.com/cursor/plugins/tree/main/cursor-team-kit) (`b21ab16`, v1.0.0, MIT, Copyright (c) 2026 Cursor): its list of code slop and its rule to keep behavior unchanged; its comment kinds and keep-list adapt the `comment-sicko` agent from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`bf0c7cd`, v0.15.42, MIT, Copyright 2026 Lauren Tan); the scope check, the proof and the output are ours.

`skills/reason/why` adapts the `why` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`bf0c7cd`, v0.15.42, MIT, Copyright 2026 Lauren Tan): its rule to answer from the record, cite the authors and mark inferences; the steps and the output are ours.

`skills/stages/interrogate` adapts the `interrogate` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`ab1f702`, v0.15.35, MIT, Copyright 2026 Lauren Tan): its scope, its brief to the adversaries, its rule that a finding survives only a rerun, and its output; the split of the attack surface, the check against the base and the cleanup are ours, and the panel came from our `check`. It drops upstream's `disable-model-invocation: true` so a request in words can start it, and says instead that only the owner's ask does.

`skills/stages/recall` adapts the `recall` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (read at the v0.15.44 tree `e58dd04`; its recall text last changed in `2f87c85`; MIT, Copyright 2026 Lauren Tan); its `state` mode, the transcript path and the `lead (unverified)` rule are ours.

`skills/reason/reframe` (`9e278fe`, v0.15.48) and `skills/reason/in-your-own-words` (`dbf4981`, v0.15.23) copy the body of the `reframe` and `in-your-own-words` skills from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) unchanged (MIT, Copyright 2026 Lauren Tan); only the frontmatter is ours. It drops upstream's `disable-model-invocation: true` so `grill` can call them, which also lets the model trigger them unasked. They keep their pstack names, so installing pstack beside them collides.

`playbooks/teamwork.md` and `autonomous-run.md` adapt poteto-mode playbooks from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (v0.15.36, `6b03002`, MIT, Copyright 2026 Lauren Tan); `skills/stages/work/references/work-swarm.md` takes its Never Block on the Human rule from the same source.
`skills/tools/create-verification-skill` adapts the `create-verification-skill` (`c49b37a`) and `maintain-verification-skill` (`6714489`) skills from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (v0.15.51, MIT, Copyright 2026 Lauren Tan); its `references/feature-map.md` adapts upstream's `references/feature-map-example/`. Maintenance leaves proven corrections uncommitted instead of opening a PR. `skills/tools/onboard` takes the verification-skill offer from upstream `setup-pstack` step 7 (upstream commit not recorded, version not recorded, MIT, Copyright 2026 Lauren Tan); its assessment, setup order and ✓/✗ table are ours.
`skills/tools/create-formal-verification-skill` takes its shape, one skill that writes and maintains a project's verify skill, from the `create-verification-skill` (`c49b37a`) and `maintain-verification-skill` (`6714489`) skills of [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (v0.15.51, MIT, Copyright 2026 Lauren Tan); no text is copied, and the formal checks, the policy entry and the broken variants are ours.
`.claude/skills/verify-zstack-cli` adapts the `create-verification-skill` skill from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`aa9d1df`, v0.15.51, MIT, Copyright 2026 Lauren Tan); the `aa9d1df` row below says what it takes.
`skills/stages/check/references/check-exercise.md` takes its readiness, doctor, dry-run and cleanup rules from the `create-verification-skill` skill of [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (`24621db`, as commit `8bc9449` records; version not recorded; MIT, Copyright 2026 Lauren Tan).
`skills/stages/retro/references/encoding-invariants.md` takes the order of its fix levels (architecture, types, lint or CI check, test, docs), the reason asked for each higher level and the proof on a real past mistake from the `correct` skill of [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) (upstream commit not recorded, version not recorded, MIT, Copyright 2026 Lauren Tan), as issue #460 describes it; no text is copied, and the mapping to our rungs is ours.
## Upstream sync 0.15.51 (aa9d1df)
pstack is pinned at 0.15.51 (`aa9d1df`), read from [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) after our pin `6b03002`. Verdicts: adopt (copy), adapt (take the idea, our text), reject (not taken).

| Commit | Change | Verdict | Why |
|---|---|---|---|
| `2f87c85` | adds `worker.md` operator rules | adapt | ready-for-review PRs, `type(scope)` titles, a short PR body and evidence in a file fit and go into the work skill's `operator-rules.md`; "the bar in your kickoff is the whole bar" is limited to quality checks and "make any choice you can undo" to a choice that can be undone inside SCOPE and changes no ACCEPTANCE line or public behavior (any other goes to the coordinator or the owner), because the unlimited forms conflict with our fail-closed `stop_if`/`escalate_when` gates and BLOCKED rules; "no worse than base" is not taken |
| `2f87c85` | deletes the orchestrate playbook | adapt | we fold it into the teamwork playbook, which keeps its rules (canary, a verifier per PR, Land only) rather than deleting it |
| `2f87c85` | cuts the `architect` skill to two paragraphs | adapt | our `architect` keeps all of its rules and adds steps and an output |
| `2f87c85` | Opus-first routing capped at xhigh | reject | `models.json` stays the model policy |
| `bf0c7cd` | new default models | reject | `models.json` stays the model policy |
| `bf0c7cd` | edits the `comment-sicko` agent (stops routing to `how`) | reject | our `deslop` takes the agent's keep-list (2026-12-28) but never routes to another skill, so this edit carries nothing over |
| `bf0c7cd` | cuts the `why` skill to one file | adapt | the `why` skill takes its rule: answer from commits and PR discussions, cite, mark inferences |
| `e58dd04` | Gemini 4 Neon panel seat | reject | no cross-vendor panel seat (NG5); `arena` keeps our panel |
| `dd24b67` | Gemini panel seat at `neon-xhigh` | reject | same as `e58dd04`: no cross-vendor seat (NG5) |
| `aa9d1df` | `create-verification-skill` skill | adapt | `.claude/skills/verify-zstack-cli` takes its Launch, Doctor, Drive, Evidence and Cleanup sections, the `features/` map with four H2s per feature, and the rule that evidence survives cleanup; we write one project-local skill for `zstack-cli` on top of the `AGENTS.md` § Exercise recipe instead of a skill that generates others, and ship `scripts/e2e.sh` as the plan proof; `metadata.internal: "true"` keeps `npx skills add` from shipping it; the owner reversed the no-generator half on 2026-12-14: `skills/tools/create-verification-skill` now generates one for consumers (see above) |
| `aa9d1df` | `/no-prose` skill and eval playbook controls (paired and negative controls, blinded pairs, cross-vendor judging) | reject | neither touches multi-agent work; we ship no eval playbook, and cross-vendor judging needs the seat rejected above |

## pstack principles
Of the 24 principles in [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack), 22 are named in bold once each, in the step they decide; there is no index. Two are left out: `experience-first` settles product taste, which zstack-cli leaves to the owner, and `type-system-discipline` holds only for typed languages, while Boundary discipline and Model the domain cover its general part.

## Names that differ from pstack
Theirs is [cursor/plugins `pstack/`](https://github.com/cursor/plugins/tree/main/pstack) v0.15.36. Since is the commit where our name first appeared, with the older name when it has changed. Add a row in the commit that introduces a new divergence.

`sharpen`, `create-verification-skill` and the playbooks `shipping`, `perf-issue` and `pause-safely` carry pstack's names, and `create-formal-verification-skill` has the name of a pstack skill too, so these skills collide when pstack is installed beside zstack-cli.

Kinds:
- `rename`: ours maps to theirs under another name; Why says where the two differ.
- `split`: one of ours maps to two of theirs.
- `homonym`: same name, different concept.
- `rewrite`: same name and concept, our own text.
- `parallel`: our name predates the pstack import; the concepts overlap.

| Ours | Theirs | Kind | Why | Since |
|---|---|---|---|---|
| skill `poteto` | `poteto-mode` | rename | the shorter command is typed often; ours routes to our own playbooks. It was `poteto-mode` in 0.50.0 to 0.50.2 | `375862d` 2026-11-11 |
| skill `sharpen` | `sharpen` | rewrite | asks one question (build the task, or research a deeper one) unless a lens is named or the task is one small change; adds lenses, a prompt linter and `unclear.md`, which turns an unclear requirement into a prototype or a small model | `0974b3e` 2026-10-30, as `ambition` |
| playbook `shipping` | `shipping` | rewrite | ours lands one PR behind a risk verdict; theirs lands a verified stack bottom-up | `e83c556` 2026-10-23, as `ship` |
| playbook `swarm` | skill `swarm` | rewrite | a playbook over `work-swarm.md` that runs on `work full`; theirs is one skill | `5ce7106` 2026-11-13 |
| playbook `autonomous-run` | `autonomous-run`, `autopilot-full`, `autopilot-stack` | split | one file for a single job and a queue of PRs (our `autopilot` until 2026-12-26); how far it goes and whether it merges is the plan's `until`, and a merge needs four machine checks, two for the PR of a fix the run needed | `autopilot` in `f5fdfd7` 2026-11-09 |
| playbook `teamwork` | playbook `orchestrate` | rename | ours keeps the multi-day program mode under a teamwork name and is rebuilt on the SLP roles (Supervisor, Lead, Peer) of [this article](https://vhlam.com/article/agent-orchestration-multi-agent-slp), in our own words; theirs deleted that playbook in `2f87c85` | `a9b811f` 2026-12-08 |
| skill `technical-writing` | `unslop`, `technical-writing` | split | covers only research drafts and changelogs; shares the name of their broader skill, so installing pstack beside it collides | `32b85fe` 2026-11-16 |
| skill `arena` | `arena` | rewrite | six steps on `work-swarm.md`, plus an output template | `96d9318` 2026-10-23 |
| skill `how` | `how` | rewrite | the main agent explains; `scout`s explore only a complex question; theirs spawns an explainer every time | `b3f6075` 2026-11-13 |
| skill `why` | `why` | rewrite | names the Git and GitHub commands, reads plan decisions when the trail is thin, and has a fixed output; read-only | `61c840e` 2026-12-28 |
| skill `deslop` | `no-comments` | rename | cleans code as well as comments, edits only lines the diff added, and spawns no agent; the name is from their `cursor-team-kit`, so installing that beside it collides | `85bd7e6` 2026-12-28 |
| skill `interrogate` | `interrogate` | rewrite | two adversaries by default, each with its own part of the attack surface; marks failures older than the change; several models only when the owner asks | `28d9def` 2026-12-28 |
| skill `architect` | `architect` | rewrite | writes nothing and has a fixed output; replaced the `twice` mode of `think` | `58a865a` 2026-12-28 |
| skill `retro` | `reflect`, `correct` | parallel | one skill for both; ours keeps a durable ledger and one gated fix, and ties the fix levels of `correct` to our rungs; `reflect` keeps nothing | `5a25914` 2026-09-25 |
| skill `recall` | `recall` | rewrite | adapted from pstack 0.15.44 (tree `e58dd04`, recall text from `2f87c85`); adds `recall state`, the Git-and-plan recap that replaced `watzup`, reads Claude Code transcripts, and keeps transcript and source findings `lead (unverified)` until Git confirms them | `0f09ed7` 2026-11-19 |
| skill `handoff` | playbook `pause-safely` | parallel | ours writes the plan's Current State; theirs writes a `wip:` commit and a `/tmp` note | `ab26b38` 2026-05-02 |
| skill `create-verification-skill` | `create-verification-skill`, `maintain-verification-skill` | split | one skill with `create` and `maintain` modes; writes `.claude/skills/verify-<app>/` and never commits | `b801664` 2026-12-14, as `create-verify` |
| skill `create-formal-verification-skill` | `create-verification-skill`, `maintain-verification-skill` | split | theirs drives the running app; ours binds a code area to property tests and models, writes nothing before the owner agrees, and commits on a branch | `dca1222` 2026-12-24 |
