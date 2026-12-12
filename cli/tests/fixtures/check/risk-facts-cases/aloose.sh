#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash aloose.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
on_base rust_tests src/lib.rs
printf '#[test]\nfn t() {\n    assert_eq!(1, 1);\n    assert!(%s);\n}\n' true >"$REPO/src/lib.rs"
commit
