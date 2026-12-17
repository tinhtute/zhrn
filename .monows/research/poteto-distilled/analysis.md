# `poteto-distilled` read against `zhrn` at `cli/v0.46.3`

Read on 2026-12-17. Read-only: `git` and `rg` in this repository, `gh api` and `gh search code` on GitHub. No clone of the remote, no install, no execution of the remote repo's code, no edit to this repository's skills or CLI.

Pins used for every claim:

| What | Pin |
|---|---|
| this repository | `cli/v0.46.3` = commit `55d7033d0fc4642bd21fc968f91a9486cfeef838` (annotated tag object `4359cd7b`) |
| the distilled skill | `DeaglePC/poteto-distilled` commit `c8c88e2cb6ac60fd285bb1e10845589f84a3e302`, single commit, 2026-12-17T03:24:35Z |
| its upstream claim | `cursor/plugins` `pstack/plugin.json` version 0.15.51, MIT, author Lauren Tan |
| zhrn's own upstream record | `skills/poteto/NOTICE.md` as shipped at the tag (pin 0.15.51, `aa9d1df`) |

## 1. Provenance: what is verified, and what the first draft got wrong

The claim to test was "both of these come from pstack". It holds only in part, and differently on each side.

### 1.1 `poteto-distilled` does copy pstack, in two places

Verified against the upstream tree:

- Its README states 60 skills, 24 principles and 22 playbooks. `gh api repos/cursor/plugins/contents/pstack/skills --jq length` returns 60; 24 of those are `principle-*`; `pstack/skills/poteto-mode/playbooks/` returns 22 files; `pstack/docs/guide/02-poteto-mode.md` line 3 says "matches one of twenty-two playbooks". The numbers are accurate.
- The five parts of a useful prompt — goal, done check, proof, what you already know, real constraints — appear in `skills/poteto-distilled/SKILL.md` lines 51-63 in the same order and with the same two exclusions (`the how`, `your theory of the cause`) as `pstack/docs/guide/02-poteto-mode.md` lines 44-48 and 56-59. This is a translation, not an invention.
- The 24 principles appear in `references/prompt-patterns.md` lines 114-122 under the same four groupings (core design, architecture boundaries, verification, delegation and meta) as `pstack/docs/guide/08-principles.md` lines 29-68, with the same names.

### 1.2 Three of its headline frameworks are not pstack text

`references/harness-and-management.md` presents the mode's core as:

- the seven-layer deterministic anti-pyramid (lines 3-13),
- the five-level trust ladder (lines 17-24),
- TRM, the Grove management reading (lines 27-37).

Checks: `gh search code 'trust ladder' --repo cursor/plugins` returns nothing; `'formal methods'` returns nothing; a grep over every `pstack/docs/guide/*.md` for `pyramid`, `trust ladder`, `TRM`, `Grove`, `limiting step` returns nothing (only `feature map` and `decisions.tsv` match, both genuinely upstream). The skill's own README attributes its sources at repository level only ("`poteto.fyi`, `pstack` v0.15.51, 260 X posts"), with no link per claim.

So: the skill is a distillation, and two thirds of its pstack lineage is real. The seven layers, the five levels and TRM come from somewhere else that the repository does not name. They are usable as proposals; they are not citable as pstack.

### 1.3 `zhrn` did not come from pstack; it ports from it and says so

`skills/poteto/NOTICE.md` is the record, and it is more specific than anything in the distilled skill:

- lines 4-13 name the adapted file, the upstream commit, the version, the license and the copyright holder, per file.
- lines 14-27 are a table of every upstream commit since the previous pin, each with a verdict — adopt, adapt or reject — and a reason. Nine rows.
- lines 29-58 map names that differ, with the commit that introduced each divergence.
- The history is the other way round from the claim: first commit `fffb2fe6` is 2026-04-06, and the router's `poteto` name arrives on 2026-11-11 in `375862de` as a rename of `mono`. `NOTICE.md` line 37 already calls one relationship `parallel: our name predates the pstack import`.

Two adaptations are verbatim copies of upstream bodies (`reframe`, `in-your-own-words`, NOTICE line 10), which is why editing either would falsify the notice: that constraint is recorded in the `distilled-briefs` plan as a non-goal.

## 2. What the distilled skill actually is

| Path | Lines | What it holds |
|---|---|---|
| `skills/poteto-distilled/SKILL.md` | 113 | frontmatter with trigger words, a four-mode router, a prompt diagnosis table, the five elements, X-voice hard rules, a delivery self-check |
| `references/prompt-patterns.md` | 149 | 12 bilingual prompt templates, the 24-principle dictionary, 40 terms, 14 pitfalls |
| `references/x-voice-playbook.md` | 98 | a quantified fingerprint (N=250), six tweet archetypes, English-to-Chinese transfer, before/after rewrites |
| `references/unslop-and-writing-rules.md` | 49 | banned-word and banned-pattern lists |
| `references/harness-and-management.md` | 63 | the seven layers, five levels, TRM, skill-authoring rules, blind-eval discipline |
| `references/evolution-protocol.md` | 72 | a JSON cursor, a three-source daily sweep, merge-not-append rules, a 160-line cap |
| `bot/SOUL.md`, `bot/daily-evolution-prompt.md`, `bot/setup-prompt.md` | 19 / 14 / 17 | an "Orca Bot" personality, a daily routine prompt, a copy-paste install prompt |

Total skill text: 544 lines across 6 markdown files, plus 3 bot files. There is no executable check anywhere in the repository: no test, no CI workflow, no script.

## 3. `zhrn` at the same tag, for scale

- 427 tracked files: 107 under `skills/`, 241 under `cli/`, 6 agent definitions.
- 100 markdown files under `skills/`, 3,916 lines; 17 playbooks under `skills/poteto/playbooks/` totalling 255 lines.
- 24 `SKILL.md` under `skills/`; the validator reports 25 valid because it also walks `.claude/skills/verify-zhrn/`, and excludes the negative fixture at `scripts/ci/fixtures/bad-skill/`.
- `cli/src/`: 51 TypeScript files, 10,837 lines. `cli/tests/`: 179 files — 39 `*.test.ts` and 136 fixture files. This is the number to quote; an earlier draft said "179 test files", which counted fixtures as tests.
- Gates: 3 workflows, and the gate list in `AGENTS.md` lines 22-57.

## 4. The same task, both ways

Task: a latency regression on one endpoint.

`zhrn`: `skills/poteto/SKILL.md` line 18 routes "slow, latency, memory, throughput regression" to `playbooks/perf.md`; line 33 says the todo list's first items are that playbook's steps copied verbatim; line 35 says each step resolves a skill and stops with a dependency report if one is missing. `playbooks/perf.md` lines 2-10 then run: baseline on the real surface with `scripts/bench.sh` and a named limiter, `hunt` from the trace rather than the source, prior art, the seven "do less" mantras cheapest first, one change per attempt re-measured, `check` comparing artifacts with "inconclusive is not a pass", and `git` only on request. The result is bound by the plan's lane and proof set.

`poteto-distilled`: `SKILL.md` lines 38-49 pick a tactic from a table (here: "the agent said it fixed it but did not" → the empirical mantra), lines 51-63 check the brief against the five elements and delete the how and the guess, and `references/prompt-patterns.md` lines 65-74 supply the "be empirical" line and seven benchmark questions. It returns a better brief and stops. Nothing enforces what happens next.

That is the real difference: one owns the outcome until an artifact exists, the other owns the brief until it reads well. They compose; they do not compete.

## 5. State and verification

| | `poteto-distilled` | `zhrn` |
|---|---|---|
| Task state | none | plan file with a machine block, `lane:`, append-only `## Log` and `## Validation` |
| State of the skill itself | a JSON cursor in the bot's memory, proposed but not shipped | frontmatter version per skill (e.g. `skills/stages/brainstorm/SKILL.md` line 7), `CHANGELOG.md`, release tags |
| Verification | prose checklists at `SKILL.md` lines 109-113 and `evolution-protocol.md` lines 67-72 | `zhrn check proof` keeps each exit code (`skills/stages/check/references/check.md` line 26), a per-lane proof matrix (line 4), `proof_gaps:` blocks a verdict (line 29) |
| Enforcement of that verification | none | **optional** pre-commit hook: `scripts/install-git-hooks.sh` re-executes cited proofs (`AGENTS.md` lines 59-60). Not on by default — the always-on gate is CI |
| CI | none | `.github/workflows/skills-ci.yml` validates every tracked `SKILL.md`; `cli-ci.yml` runs the test suite |
| Length discipline | a 160-line cap on `SKILL.md`, stated but unenforced | none: `scripts/ci/validate-skills.sh` checks frontmatter only, with no line cap |

The hook correction matters for how zhrn's own guarantee is described: proof re-execution protects a repository only after someone runs `bash scripts/install-git-hooks.sh --force`, and a fresh clone has nothing. Quote CI when a claim must hold for every clone.

## 6. Gaps worth closing, and the plan that closes each

| Gap in zhrn today | Evidence it is absent | Plan |
|---|---|---|
| No way to tell whether a distilled prompt skill actually helps, or what it costs | `evals/` holds one study (`check-spend`) with method and scripts but no skill-level A/B arm | `distilled-eval` (P0) |
| No user-facing card for writing a brief; the five elements live only inside `brainstorm` | `skills/poteto/SKILL.md` routes playbooks, not a brief; `brainstorm-lock.md` step 4 asks boundary questions without naming what a brief is missing | `distilled-briefs` (P1, A) |
| `technical-writing` covers changelogs and research drafts, not PR body, release note and handoff with a pointer per claim | `skills/tools/technical-writing/` as shipped | `distilled-briefs` (P1, B) |
| No stated ladder for how much autonomy a task buys, and no rule that drops a level after a failure | `work-swarm.md` decides parallelism by surface, not by evidence level; `check-risk.md` has no degradation trigger | `distilled-trust` (P1) |
| Nothing stops an agent from lowering its own lane or widening a path list | `AGENTS.md` Unattended Shipping is owner-owned but has no guard fixture for a self-service edit | `distilled-trust` (P1, R6) |
| Upstream intake has a pin and a verdict table but no ledger, no duplicate check, no length cap and no dry-run | `skills/poteto/NOTICE.md`; `validate-skills.sh` has no cap | `distilled-upstream` (P2) |

Each plan carries its own requirements with acceptance commands, so the gap is checkable rather than described.

## 7. What not to take

- The X-voice fingerprint (lowercase openings 91.2%, no trailing period 76.4%, zero em dashes in 250 samples) is a style rule with no dataset behind it. It is fine as a hint and unfit as a repository rule; a paraphrase that cannot be re-derived should not become a gate.
- The "Orca Bot" blueprint and its daily self-evolution routine: a second agent runtime, a cursor file and a scheduler, against this repository's non-goal of no parallel control-plane state.
- The 160-line `SKILL.md` cap as a fact: take the idea (a cap), not the number; the number is the owner's.
- Treating the seven layers or the five levels as an upstream claim. If they enter, they enter in our words, with no pstack citation, because pstack has nothing to cite.

## 8. Trade-offs, stated plainly

Taking the eval plan costs 2-3 hours of agent time and buys one answer about one skill. Taking the briefs and trust plans costs four skill-reference edits and two shell guards, and buys checkable rules where today there is advice. Taking the upstream plan costs three scripts and buys an audit trail; its price is two more files to maintain for a repository whose upstream moves monthly.

The honest read is that the distilled skill's value to zhrn is not its text. It is three habits zhrn does not have: a card written for the person writing the brief, a cap with a cursor so a skill cannot grow quietly, and the refusal to state a framework's origin loosely. The text itself is 544 lines that overlap skills zhrn already owns.

## 9. Limits of this analysis

- No execution of the distilled skill, and no execution of the remote repository's code. Every claim about its behaviour is read from its files.
- The 260-post and N=250 figures in the skill are not reproducible from the repository: no dataset, no query, no script. They are quoted here as its claims, never as findings.
- The three frameworks in 1.2 are shown to be absent from `cursor/plugins`, which is not the same as showing where they came from.
- `gh search code` indexes the default branch, so a phrase could exist in a pstack branch that was never merged.
- zhrn's numbers are read at `55d7033d`; later commits may change them.
