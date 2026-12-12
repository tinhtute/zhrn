#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash excl.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
mkdir -p "$REPO/cli/tests"
seq 1 10 >"$REPO/cli/tests/a.rs"
seq 1 10 >"$REPO/src/foo_test.go"
seq 1 10 >"$REPO/src/test_foo.py"
seq 1 10 >"$REPO/Cargo.lock"
seq 1 10 >"$REPO/src/api.generated.ts"
printf 'src/gen.rs linguist-generated\n' >"$REPO/.gitattributes"
g checkout -q main
g add .gitattributes
g commit -q -m "base attributes"
g checkout -q -B change
seq 1 10 >"$REPO/src/gen.rs"
seq 1 7 >"$REPO/src/lib.rs"
commit
