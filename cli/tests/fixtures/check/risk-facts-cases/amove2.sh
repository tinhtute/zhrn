#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash amove2.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
on_base rust_tests src/a.rs
printf '#[test]\nfn t() {\n    assert_eq!(1, 1);\n}\n' >"$REPO/src/a.rs"
printf '#[test]\nfn u() {\n    assert_eq!(2, 2);\n}\n' >"$REPO/src/b.rs"
commit
