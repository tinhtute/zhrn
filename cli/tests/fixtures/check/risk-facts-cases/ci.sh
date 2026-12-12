#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash ci.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo '- Always-review paths: scripts/ci/**, .github/**, cli/package.json'
mkdir -p "$REPO/.github/workflows"
printf 'on: push\n' >"$REPO/.github/x.yml"
commit
