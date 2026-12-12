#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash exemptpartial.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo "$(printf -- '- Review-exempt paths: .github/dependabot.yml, AGENTS.md')"
mkdir -p "$REPO/.github/workflows"
printf 'version: 2\n' >"$REPO/.github/dependabot.yml"
printf 'on: push\n' >"$REPO/.github/workflows/ci.yml"
printf '# changed\n' >>"$REPO/AGENTS.md"
commit
