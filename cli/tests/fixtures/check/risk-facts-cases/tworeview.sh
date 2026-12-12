#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash tworeview.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo "$(printf -- '- Always-review paths: tools/**\n- Always-review paths: db/**')"
mkdir -p "$REPO/db"
printf 'x\n' >"$REPO/db/x.sql"
commit
