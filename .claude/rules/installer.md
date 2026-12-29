---
paths:
  - "cli/src/installer/**"
  - "cli/src/transaction/**"
  - "cli/src/projection/**"
  - "cli/tests/formal/installer-*/**"
  - "cli/tests/formal/transaction-plan/**"
  - "cli/tests/formal/projection-documents/**"
  - "cli/tests/formal/_lib/**"
  - "scripts/ci/test-formal-pilot.sh"
---
# Installer: formal checks

A change to these files can lose a user's own files in a repository zstack-cli is installed in. After a change, run both commands from the repository root, after `bun install` in `cli/`:

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts
bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan
```

What each check covers, and what to do when one fails: `.claude/skills/verify-installer/SKILL.md`. A gate on a change here needs the `property` class in its proof set (`.monows/proof-policy.json`), and CI runs the commands again on every PR that touches these paths, with or without a plan.
