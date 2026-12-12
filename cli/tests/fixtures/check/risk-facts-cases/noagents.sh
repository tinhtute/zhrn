#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash noagents.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
printf 'x\n' >"$REPO/.gitlab-ci.yml"
printf '# changed\n' >>"$REPO/AGENTS.md"
commit
