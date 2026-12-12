#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash docs.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
mkdir -p "$REPO/docs/guide"
seq 1 300 >"$REPO/docs/guide/a.txt"
seq 1 200 >"$REPO/README.md"
commit
