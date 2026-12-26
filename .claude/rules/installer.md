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

A change to these files can lose a user's own files in a repository zhrn is installed in. After a change, run both commands from the repository root, after `bun install` in `cli/`:

```bash checks
bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents
bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts
```

What each check covers, and what to do when one fails: `.claude/skills/verify-installer/SKILL.md`. A gate on a change here needs the `property` class and both commands, byte for byte, in its proof set (`.monows/proof-policy.json`).
