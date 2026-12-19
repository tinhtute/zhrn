# Brief card
Read before a plan locks, or when a brief, prompt or task description reads vague. A brief that names the five elements and carries none of the three things to strip is ready. A brief missing an element gets the one question the diagnosis table gives for it, not a rewrite from scratch.

## Five elements
| element | what it says | one-line test |
|---|---|---|
| goal | the outcome, as a change someone can observe | Test: can a reader say what is different, and for whom, once it is done? |
| done check | the observable condition that ends the work | Test: could two people disagree about whether it is met? If so, it is not one. |
| proof | the artifact that shows the done check holds: a command with its output, a test, a screenshot, a URL | Test: could someone who was not there re-run or open it? |
| known context | what is already known: files, errors seen, prior attempts, links | Test: does it save the reader a search they would otherwise repeat? |
| real constraints | limits that hold whatever the approach: compatibility, paths not to touch, deadline, budget | Test: would breaking it make the result wrong, not just different? |

## Strip three things
- **the how** — the approach is the worker's to choose; a stated how caps the result at the writer's first guess.
- **the step list** — numbered steps the worker can derive from the goal and the done check; they go stale the moment one step fails.
- **the theory of the cause** — a guess at why something breaks anchors the search; put the symptom and its evidence under known context instead.

Exception: keep the how for a low-TRM, high-risk step, where the worker has little track record on that kind of step (low task-relevant maturity) and a wrong move is costly to undo, such as a data migration, a force-push or a public release. Name that step, the how, and why.

## Diagnosis
| missing | the one question that adds it |
|---|---|
| goal | What is different, and for whom, once this is done? |
| done check | What will you look at to decide it is finished? |
| proof | Which command, test, screenshot or URL will show it? |
| known context | What have you already tried or seen, and where? |
| real constraints | What must stay true no matter how this is built? |

Ask only the rows that are missing, one question each, and keep the rest of the brief as written.

## Example
Request (a made-up repository): "make the release script more reliable". It names no goal, done check or proof. The diagnosis questions get these answers, and the brief becomes:

Goal: `scripts/release.sh` stops with a non-zero exit when the tag already exists, instead of overwriting it. Done when a second run with the same version exits non-zero and leaves the tag unchanged. Proof: `bash scripts/ci/test-release.sh` exits 0, with its tail pasted into the report. Known context: the last release overwrote a tag, and the script has no existence check. Constraints: no change to the version format, and `.github/**` stays untouched.

The same proof line goes into the PR body, next to the change it proves: `bash scripts/ci/test-release.sh` exit 0, plus the output tail. A reviewer re-runs that one command and needs nothing from the chat.
