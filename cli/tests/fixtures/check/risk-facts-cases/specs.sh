#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash specs.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
mkdir -p "$REPO/web" "$REPO/test"
printf 'a\n' >"$REPO/web/foo.spec.ts"
printf 'b\n' >"$REPO/test/a_case.js"
g checkout -q main
g add -A
g commit -q -m "base specs"
g checkout -q -B change
g rm -q web/foo.spec.ts test/a_case.js
commit
