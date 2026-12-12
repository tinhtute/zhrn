#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash quote.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
mkdir -p "$REPO/docs"
printf 'x\n' >"$REPO/docs/we\"ird *name.md"
commit
