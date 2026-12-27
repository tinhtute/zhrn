---
paths:
  - "cli/src/check/risk.ts"
  - "cli/src/paths/**"
  - "cli/tests/formal/check-risk/**"
  - "cli/tests/formal/paths-index/**"
  - "cli/tests/formal/_lib/**"
  - "scripts/ci/test-formal-pilot.sh"
---
# Risk facts: formal checks

A change to these files can let a risky pull request merge without a person reading it, or lower the lane the plan guard asks for. After a change, run both commands from the repository root, after `bun install` in `cli/`:

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts
```

What each check covers, and what to do when one fails: `.claude/skills/verify-risk/SKILL.md`. A gate on a change here needs the `property` class in its proof set (`.monows/proof-policy.json`), and CI runs both commands again on every PR that touches these paths, with or without a plan.
