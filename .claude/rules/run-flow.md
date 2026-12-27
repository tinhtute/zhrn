---
paths:
  - "cli/src/plan/**"
  - "cli/tests/formal/run-flow/**"
  - "cli/tests/formal/plan-*/**"
  - "cli/tests/formal/_lib/**"
  - "scripts/ci/test-formal-pilot.sh"
---
# Run flow: formal checks

A change to these files can let a run deploy code nobody approved, or close a plan nobody checked. After a change, run both commands from the repository root, after `bun install` in `cli/`:

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
```

What each check covers, and what to do when one fails: `.claude/skills/verify-run-flow/SKILL.md`. A gate on a change here needs the `model` class in its proof set (`.monows/proof-policy.json`), and CI runs both commands again on every PR that touches these paths, with or without a plan.
