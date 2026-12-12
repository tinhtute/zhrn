#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash aadd.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
on_base rust_tests src/lib.rs
printf '#[test]\nfn u() {\n    assert_eq!(3, 3);\n}\n' >>"$REPO/src/lib.rs"
commit
