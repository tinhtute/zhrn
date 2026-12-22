# distilled-blind: does a Mode A rewrite of a brief change the outcome?

One question, answered with evidence and allowed to come back `inconclusive`:
if a brief is rewritten by `poteto-distilled` Mode A
(`DeaglePC/poteto-distilled@c8c88e2cb6ac60fd285bb1e10845589f84a3e302`) before
an agent works it, does the outcome change, and at what cost in minutes and
tokens? The owner abandoned the plan before the run, so there is no result:
`.monows/plans/completed/distilled-eval.md`. Background:
`.monows/research/poteto-distilled/analysis.md`.

## Method

- **Pre-registration.** `prereg.json` freezes the arms, the three task ids,
  two repetitions, the runner model (`opus`), the rubric, the promote
  threshold, the exclusion rule, the stop predicate and the sha256 of every
  harness file, before the first cell runs (hillclimb step 2).
  `prereg.py --verify` prints them and refuses any edit made after the
  freeze commit.
- **Arms.** Arm A gets the task brief after one Mode A pass, made in its own
  session with no zhrn skill loaded; arm B gets the brief unchanged. Model,
  runner prompt, tools and cap are shared. `prereg.py --check-arms` checks
  that the arms differ in `brief_source` only and that no prompt or cell
  names an arm.
- **Tasks.** `tasks/T01..T03/task.md`, one per claim family: diagnose a
  failing script, rewrite a vague brief, review a PR body for unsupported
  claims. Each has a goal, a done check and the files to hand back. `leak.py`
  refuses any task whose id, path or text contains a word that tells the
  runner it is being measured; `tests/test_leak.py` proves it fires on a
  planted fixture.
- **Judge.** Another vendor family than the runner's; **not yet named by the
  owner** (`pending.judge` in `prereg.json`, outside the frozen block; it
  must be set, in its own commit, before the first judge pass). The judge sees
  the labels X and Y only and grades each pair twice with the labels swapped.
  `verdict.py` parses one schema; `inconclusive` is its own value, never
  folded into `tie`.
- **Threshold and stop predicate.** Promote when arm A wins at least 5 of 6
  pairs with both judge passes agreeing; otherwise inconclusive. The run stops
  only when all 12 cells are attempted and both passes are recorded for all 6
  pairs, so a lucky pilot cannot end it.
- **Exclusion rule.** No cell is dropped: an infrastructure failure is re-run
  once in a fresh directory, then its pair is scored inconclusive; a cell over
  the 20-minute cap is judged and flagged, over 40 minutes escalates. This is
  a **lead choice 2026-12-18, owner not yet confirmed, changeable by a
  re-freeze before the run phase**.
- **Cost.** `spend.py` reports minutes and tokens per arm and per cell. It
  imports the transcript parser of `evals/check-spend/spend.py` rather than
  copying it; `CLAUDE_PROJECT_DIRS` limits it to the eval's transcript
  directories.

## What a cell is

One task × one arm × one repetition: 3 × 2 × 2 = 12 cells, plus a pilot of
one task × both arms that is not counted. A cell runs in a fresh, empty
directory outside this repository (so the runner cannot read this harness),
in a fresh session, on the runner model, capped at 20 minutes. Its record
lives in `runs/<cell>/` (git-ignored, see `.gitignore`), named by an opaque
id that does not name the arm:

| File | Holds |
|---|---|
| `cell.json` | `cell`, `task`, `rep`, `arm`, `project_dir` (transcript directory under `~/.claude/projects`) |
| `brief.md` | the brief the runner received (arm A: the Mode A output; arm B: `task.md` verbatim) |
| `prompt.md` | the full runner prompt: `runner_prompt` filled with the brief |
| `out/` | the files the task asks to hand back |

`{out_dir}` and the cell's working directory are neutral paths outside this
repository (for example `/tmp/w-<id>/`), with no leak word in the path; the
handed-back files are copied into `runs/<cell>/out/` after the cell ends, so
no runner prompt carries `evals/distilled-blind/`.

For arm A the Mode A transform prompt and its session's transcript directory
are stored too (`transform.md`, `transform_project_dir` in `cell.json`), so
both prompts of the cell can be read back. `runs/key.json` never reaches the
judge; `runs/judged.jsonl` holds one line per judge pass.

### key.json

One entry per pair. Each pass names the cell behind each label and that
cell's arm; pass 2 swaps the cells of pass 1:

```json
{"p01": {"task": "T01", "rep": 1,
         "1": {"X": {"cell": "c-01", "arm": "A"}, "Y": {"cell": "c-02", "arm": "B"}},
         "2": {"X": {"cell": "c-02", "arm": "B"}, "Y": {"cell": "c-01", "arm": "A"}}}}
```

`verdict.py` does not trust the arm in the key alone. It refuses (exit 1,
`verdict=refused`) unless every named cell exists as `runs/<cell>/cell.json`,
that file's `task`, `rep` and `arm` equal the entry's `task`, `rep` and the
label's `arm`, each pass names one arm-A and one arm-B cell, and every cell is
named exactly once per pass. A key whose arms are all inverted, or one that
maps labels to arms without naming cells, is refused.

## decision.tsv

Per hillclimb step 4, the run keeps `decision.tsv` **outside the
repository** (the session scratchpad), one row per cell, read before each
cell: `cell, task, rep, arm, started, minutes, transcript, outcome, note`.
It is the run's working log; the committed record is the cost table and the
result file.

## Reproduce

```bash
cd evals/distilled-blind
python3 -I prereg.py --verify --expect <frozen_sha256 from the plan Log>   # non-zero after any edit
python3 -I prereg.py --check-arms             # the arms differ in one field only
python3 -I leak.py tasks                      # 0 on the real tasks
python3 -I tests/test_leak.py                 # leak.py fires on the planted fixture
python3 -I tests/test_verdict.py              # verdict.py on good and planted-bad runs
python3 -I verdict.py --selftest
python3 -I verdict.py --summary runs --expect <frozen_sha256>   # refuses partial data; cells=, pairs, verdict
CLAUDE_PROJECT_DIRS=<dir>,<dir> python3 -I spend.py runs   # minutes and tokens per arm
```

## Freezing and re-freezing

`prereg.py --freeze` hashes the harness files and the frozen block; commit
that; `prereg.py --record-commit` writes that commit's SHA into
`freeze_commit`; commit again. So a freeze is two commits, and the first one
must stay reachable: a squash or a rebase of the branch orphans the SHA and
`--verify` then fails. A re-freeze before the run phase repeats the two steps;
after the first cell, the frozen block is not edited.

**The external anchor.** `prereg.py` hashes itself, so an edited
`prereg.py` that rewrites the hashes, or a full re-freeze, still passes a
bare `--verify`. Only `--verify --expect <frozen_sha256>`, with the hash the
lead records in the plan Log, catches that; `verdict.py --summary` requires
`--expect` and runs that check before it computes anything. `--verify` also
checks that the threshold and stop-predicate prose states the same numbers as
`threshold.pairs` and `threshold.min_arm_a_wins`.

**What the hash covers.** The `frozen` block and the bytes of `prereg.py`,
`leak.py`, `verdict.py`, `spend.py` and the three task files. Not
`README.md`, and not `pending.judge`: naming the judge does not break the
freeze, so it goes in its own commit and in the plan Log.

## Limits

- Both arms run with the same globally installed skills; the eval isolates
  the brief, not the agent's environment.
- The tasks were written for this eval; the result says nothing about a
  repository the skill was not distilled from, X-voice quality or cost at
  scale.
- `verdict.py` binds each key label to a real cell, but it cannot tell which
  cell the judge actually saw as X. A key that swaps the whole X and Y
  entries (cell and arm together) in both passes still passes every check
  and flips every outcome; `key.json` and `cell.json` alone cannot detect
  it. Only a record of what the judge was shown, kept apart from the key,
  would.
