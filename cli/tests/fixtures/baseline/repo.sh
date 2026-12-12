#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash repo.sh -> a repo with one commit holding AGENTS.md (the Gate Commands
# section of AGENTS.md at the source commit) and plan.md (a copy of plan-before.md).
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
git -C "$REPO" init -q -b main
cp "$here/AGENTS.gate-commands.md" "$REPO/AGENTS.md"
cp "$here/plan-before.md" "$REPO/plan.md"
git -C "$REPO" add AGENTS.md plan.md
git -C "$REPO" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q -m base
