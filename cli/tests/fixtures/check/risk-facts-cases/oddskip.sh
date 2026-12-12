#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash oddskip.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
printf '%s(1)\n' xit >"$REPO/src/we\"ird.js"
printf '%s(2)\n' xit >"$REPO/src/my spec.js"
commit
