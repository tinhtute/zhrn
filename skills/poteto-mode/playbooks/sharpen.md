# Playbook: sharpen
Target: a task, a prompt, or an existing feature to rework deeper (a path, PR or plan). Writes the rewrite, then whatever the owner's chosen route writes.

1. `sharpen` — restate the task as A and ask its one question, unless the skill skips it: build A, or research a deeper A first. A yes to a rewrite that exists starts at step 4. "Build A" → route to the playbook that fits A and skip the steps below.
2. `sharpen` — pick the lens (depth by default); for an existing feature, read its code, tests and history as `Raw:` and its current tests as the floor for `Judge:`.
3. `sharpen` — run `scripts/lint-prompt.sh --lens <lens>` on the rewrite until it prints `ok`.
4. The owner picks the route: run now → `feature`, `research`, or `swarm` (range, one field per sub-agent); rework in a new session → `brainstorm lock` the rewrite as the Goal of `.monows/plans/active/{slug}.md`, then `handoff`; else stop.

Reply: the answer to the question; for a deeper A the field and expert moves, the rewrite in one fenced block, the lint result, and the route taken (plan path when handed off).
