# migrate audit: 10 records

> Read-only audit of 2026-12-22 against `8e6b5350` (0.49.0), run from the `claude-api` skill's guide. Class per record: apply, owner, measure, drop.
> **Already applied in #453, merged 2026-12-25. Do not apply it again.** That PR applied the text edits in [safe.patch](safe.patch) and [owner.patch](owner.patch). The records marked measure or drop were not applied. M8 was added later, in #492. See [../README.md](../README.md).

👾 · 10 records from the 7 scan findings (M4 and M5 split in two, M8 is new): 2 apply, 4 measure, 2 owner, 2 drop. I changed nothing, and no record touches `check-review.md`, so the owner's uncommitted edit doesn't overlap.

Changes from my scan:
- **M5:** the skill `model:` field lasts one turn, not the session.
- **M6:** the owner abandoned that eval on 2026-12-19, which my scan missed.

**M1 | skills/stages/work/references/work-swarm.md:65 | measure**
- OLD: ``(strongest tier) at `medium` ``
- NEW: no new value yet. Current `medium`, candidate `high`, which would read ``(strongest tier) at `high` ``.
- WHY: this row sends the hardest work to Fable one level below its default. The Fable 5.2 guide says to start at `high` and that most of the capability gain arrives by `high`.
- ORIGIN: 1a8232ff, 2026-11-12, "stop on open specs; extend the retry ladder". Last touched by 19adebd1 the same day. No reason or run is recorded for `medium`, and I don't know which Fable version was current then.
- PINS: no test or script greps it. AGENTS.md asks for `cd cli && bun test` after any edit under `skills/stages/*/references/`.
- CHECK (only if `high` wins): ``grep -qF '(strongest tier) at `high`' skills/stages/work/references/work-swarm.md``

**M2 | skills/stages/work/references/work-swarm.md:106 | apply**
- OLD: `the next model at its default effort`
- NEW: `the next model at its role's default effort`
- WHY: "its default effort" can be read as Fable's own default (`high`), while line 65 says `medium` and line 108 says "its role's default effort".
- ORIGIN: 1a8232ff, 2026-11-12; last touched by 19adebd1. No reason recorded for the wording.
- PINS: none. The same `bun test` rule as M1 applies.
- CHECK: `grep -qF "at its role's default effort" skills/stages/work/references/work-swarm.md`

**M3 | models.json:27 and agents/scout.md:5 | measure**
- OLD: `"effort": "low",` in `models.json`; `effort: low` in `agents/scout.md`
- NEW: no new value yet. Current `low`, candidate `medium`, in both files.
- WHY: the guide says Haiku 5.5 at `low` is more likely to skip a search or stop early in long agent prompts, and searching is the scout's job.
- ORIGIN: f80d1521, 2026-11-10, "tier agent models and effort by task complexity". No run recorded. Haiku 5.5 was already in use (`.monows/WORKFLOW.md:22`, "as of 2026-10-21"), so this is an unmeasured choice, not a leftover from an older model.
- PINS:
  - Both files must change together, because `scripts/ci/test-agent-models.sh:24-27` compares them.
  - Installed copies change only after `bash scripts/install-agents.sh`.
- CHECK (only if `medium` wins): `jq -e '.agents[] | select(.agent=="scout") | .effort == "medium"' models.json && bash scripts/ci/test-agent-models.sh`

**M4a | models.json:46 and agents/verifier.md:5 | measure**
- OLD: `"effort": "high",` in `models.json`; `effort: high` in `agents/verifier.md`
- NEW: no new value yet. Current `high`, candidate `medium`, in both files.
- WHY: the value was set before Opus 5.6. The guide says to start that model at `medium` and that a level doesn't mean the same amount of thinking as on Opus 5.5.
- ORIGIN: 283bac90, 2026-11-10, "verifier on opus/high with a fable advisor". Recorded reason: "Cheaper default verifier; it consults Fable before a verdict on an opus-written diff". The same day, f80d1521 had moved it from `xhigh` to `high` and f7edae3e to `medium`.
- PINS:
  - `work-swarm.md:58` says ``(`opus` at `high`, read-only`` and must change too.
  - `test-agent-models.sh:24-27` compares the two files.
  - Leave the dated records in `evals/check-spend/` as history. `research/03-proposals.md:10` there already proposes `medium`.
- CHECK (only if `medium` wins): `jq -e '.agents[] | select(.agent=="verifier") | .effort == "medium"' models.json && bash scripts/ci/test-agent-models.sh`

**M4b | models.json:53 and agents/architect.md:5 | measure**
- OLD in `models.json` (two lines; the second alone is too weak an anchor):
```
reversal conditions",
      "effort": "high"
```
- OLD in `agents/architect.md`: `effort: high`
- NEW: no new value yet. Current `high`, candidate `medium`, in both files.
- WHY: same as M4a. This agent runs rarely and on hard-to-reverse choices, so measure it after the verifier.
- ORIGIN: 1cace0af, 2026-11-13, "add the read-only architect agent". No reason given for `high`.
- PINS: `test-agent-models.sh:24-27`.
- CHECK (only if `medium` wins): `jq -e '.agents[] | select(.agent=="architect") | .effort == "medium"' models.json && bash scripts/ci/test-agent-models.sh`

**M5a | skills/tools/git/SKILL.md:3 and skills/tools/librarian/SKILL.md:3 | drop**
- OLD: `model: haiku`
- NEW: none, keep it.
- WHY:
  - The field lasts one turn. Claude Code's changelog for 2.1.354 (`~/.claude/cache/changelog.md:63`) calls it "meant for one turn" and fixes sessions that stayed on it.
  - The remaining cost is one uncached read of the session on Haiku. From the guide's prices, a 200K-token session breaks even on input after about 4 requests, and output is far cheaper. I calculated this; I didn't observe it.
- ORIGIN: 9d5d47ba, 2026-05-09, "haiku for mechanical/fast tasks". `git` moved to haiku in c4e6b948, 2026-10-08.
- PINS: none.
- CHECK: none.

**M5b | line 3 of skills/reason/how/SKILL.md, skills/reason/hunt/SKILL.md, skills/reason/think/SKILL.md and skills/stages/retro/SKILL.md | owner**
- OLD: `model: opus`
- NEW: DELETE, if the owner chooses the session's model.
- WHY: in a Fable session, these deep-reasoning skills move that turn down to Opus, although `models.json` names Fable as the strongest tier.
- QUESTION: should these four run on Opus whatever the session uses (as now), or on the session's own model? Deleting the line keeps Fable sessions on Fable, but also leaves Sonnet and Haiku sessions on their smaller model. I'd keep it unless the owner mostly works in Fable sessions.
- ORIGIN:
  - The routing rule is 9d5d47ba, 2026-05-09: "opus for deep-reasoning skills".
  - `hunt` and `think`: 3632c912, 2026-09-27. `retro`: c4e6b948, 2026-10-08. `how`: b3f60753, 2026-11-13. None of these gives its own reason.
- PINS: none. No script or test reads a skill's `model:` line.
- CHECK (only if deleted): `! grep -qx 'model: opus' skills/reason/how/SKILL.md skills/reason/hunt/SKILL.md skills/reason/think/SKILL.md skills/stages/retro/SKILL.md`

**M6 | evals/distilled-blind/prereg.json:45-46 | drop**
- OLD: `"runner": "opus",` and `"mode_a_transform": "opus",`
- NEW: none, keep it.
- WHY: the eval won't run. `.monows/plans/active/distilled-eval.md:102` records "owner 2026-12-19: abandon this plan".
- ORIGIN: 6aa5e6a0, 2026-12-18, "add the distilled-blind prereg harness".
- PINS: the lines sit in the frozen block, so an edit would break the `prereg.py --verify --expect` proofs at `distilled-eval.md:17-18`.
- CHECK: none.

**M7 | cli/src/plan/guard.ts:169 | apply (option A)**
- OLD: `admits its provider-prefixed versions.`
- NEW: `allows opus, claude-opus and claude-opus-5-5; never claude-opus-x.`
- WHY: the comment promises provider-prefixed names, but the regex on line 171 accepts only an optional `claude-` prefix and a numeric version.
- Option B, not picked: widen the regex to accept `us.anthropic.…`, `-fast` and `[1m]`.
  - It loosens the judge rule, so it would be an owner decision.
  - `[1m]` also needs the `MODEL` regex changed at `cli/src/plan/block.ts:79` and `cli/src/plan/migrate.ts:52`, plus new tests.
- ORIGIN: ca1f0ea1, 2026-12-05, had the accurate comment. 694304b8, 2026-12-09, introduced "provider-prefixed", and 0edcd7cd, the same day, wrote the present line. No reason is recorded for that phrase.
- PINS: nothing greps the comment. `cli/tests/unit/plan/guard.test.ts:320-322` already asserts the behaviour the new text describes. `cli/src/plan/**` is on the high-risk path list, so the PR needs review.
- CHECK: `grep -qF 'never claude-opus-x' cli/src/plan/guard.ts`

**M8 | models.json:6-7 | owner (new policy field)**
- OLD:
```
    "strongest": "fable"
  },
```
- NEW:
```
    "strongest": "fable"
  },
  "checkedOn": {},
```
- SHAPE: keys are tier names, values are full model IDs, and a missing key means "not checked". Once every tier has been checked on today's models it would read:
```
"checkedOn": {
  "fast": "claude-haiku-5-5",
  "worker": "claude-sonnet-5-6",
  "default": "claude-opus-5-6",
  "strongest": "claude-fable-5-2"
}
```
  Start with `{}`: no effort run is recorded for any tier. Add an ID only after a run such as M1, M3 or M4.
- WHY: tiers name aliases, so when `opus` moved from 5.5 to 5.6, nothing in the repository could show that the settings were now unchecked.
- WHO READS IT: nobody today, so it needs a reader.
  - `judgePolicyOf` (`guard.ts:1176`) already parses `models.json` but takes only `judges` and `judgeProfiles`.
  - I suggest a warning there, never a refusal, when a judge's version differs from `checkedOn`.
- INPUTS THAT CARRY THE RUNNING MODEL'S ID:
  - Inside zhrn: the judge-model field of a plan's `v:` line (`guard.ts:601`) and the older `judge_model:` bullet (`guard.ts:981`). Both are self-declared and cover only opus and fable.
  - For haiku and sonnet: only the `model` field in sub-agent transcripts (`work-swarm.md:71`). `evals/check-spend/eff.py:35` reads it; no zhrn command does.
- ORIGIN: new field. AGENTS.md requires repository authority before adding an externally observable policy, hence owner.
- PINS: `scripts/ci/test-agent-models.sh` (CI job `agent-models`) pins the file's shape. It ignores unknown keys, so add a check that each key is a tier and each value starts with `claude-<alias>-`.
- CHECK: `jq -e '.checkedOn | type == "object"' models.json`

**ASSUMPTIONS**
- Scope is HEAD 8e6b5350, with the skip list from your first message still in force.
- Target models are Opus 5.6, Sonnet 5.6, Haiku 5.5 and Fable 5.2, reached through aliases.
- Guidance comes from the claude-api guides and changelog shipped with Claude Code 2.1.354, installed here on 2026-12-22. That release added Opus 5.6 and Sonnet 5.6, so all the November effort settings predate both.
- `worker`, `engineer` and `sub-lead` at `medium` match the new defaults, so they get no record.

**COUNTS**
- apply 2: M2, M7
- measure 4: M1, M3, M4a, M4b
- owner 2: M5b, M8
- drop 2: M5a, M6
- total 10

**STILL NOT CHECKED**
- Whether any candidate effort is better: no runs, as instructed.
- That the checks pass after the edits. Before the edits, every grep and `jq` check above exits 1. I didn't run `test-agent-models.sh`.
- Which effort level a skill's one-turn model uses when the skill sets none.
- Whether an agent's own `effort:` still applies when it is dispatched with a different `model`, which affects M1.
- The session's advisor model, because settings files are out of scope.
- Skill bodies: searched for model terms, not read in full.

**Outside your command list:** I also used `git diff`, `git status`, `git rev-parse`, `git ls-tree`, `git merge-base`, `ls`, `stat`, `cat`, `awk`, `cut` and `jq`. I read the Claude Code binary and changelog, and listed `~/.claude/agents`. All of it was read-only.
