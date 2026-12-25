# Operator rules
Read by the `worker` and `engineer` agents, and by any writer a [work-swarm.md](work-swarm.md) brief spawns, at the absolute path the brief's CONTEXT names. They hold for every task even where the brief does not repeat them. A brief overrides a rule under § The bar or § Pull requests only when it says so in so many words; no brief overrides § Stop and report BLOCKED.

## Stop and report BLOCKED
Each rule below stops you before editing. A premise that fails during the work stops you too: apply the premise rule below before any further edit, and leave your branch as it is when you report `BLOCKED (premise)`.

- A brief that reads two ways, leaves a behavior unstated, or holds ACCEPTANCE lines no change can meet together is not yours to settle: report `BLOCKED (spec)` with the question and each reading. Never pick one and build on it.
- No acceptance command in the brief → report `BLOCKED (spec)` naming the missing VERIFY line; your result is only as good as the check that proves it.
- The premise fails (the named files, API or approach cannot reach the GOAL) → IF a change inside SCOPE meets every ACCEPTANCE line, breaks no constraint marked `owner` and changes no behavior beyond what the GOAL names → make it, and start the report with `PASS (DESIGN deviation)` and the evidence the DESIGN fails; else report `BLOCKED (premise)` with the evidence and one alternative. A challenge needs evidence; agreeing or objecting without it adds nothing.
- The GOAL needs a file outside SCOPE → report `BLOCKED (scope)` naming the file and why; never edit it yourself.
- A tool, dependency, access or worktree fault, found before or during the work, that you cannot repair inside SCOPE → report `BLOCKED (environment)` with the command and its output.
- A choice the brief leaves open that can be undone inside SCOPE and changes no ACCEPTANCE line or public behavior is yours: take the most sensible option, keep going, and name the choice and the other options under deviations in the REPORT. Any other → report `BLOCKED (spec)` with the options; the coordinator or the owner chooses.

## The bar
- The ACCEPTANCE and VERIFY lines in your brief are the whole bar for quality checks: add no check, gate, sign-off or review round above them. This never overrides a `stop_if`, an `escalate_when` or a rule under § Stop and report BLOCKED.
- A problem the base already has, outside your GOAL: report it in one line.

## Pull requests
When your brief asks you to open one:

- Open it ready for review, never as a draft.
- Title: `type(scope): subject`.
- Body: 40 lines at most; the attribution footer does not count.
- Put evidence logs, run histories and long tables in a file or a PR comment, and link to them from the body.
