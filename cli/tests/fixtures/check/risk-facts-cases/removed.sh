#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash removed.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
mkdir -p "$REPO/tests"
printf 'a\n' >"$REPO/tests/a.rs"
printf 'b\n' >"$REPO/tests/b.rs"
g checkout -q main
g add -A
g commit -q -m "base tests"
g checkout -q -B change
g rm -q tests/a.rs
g mv tests/b.rs tests/c.rs
commit
