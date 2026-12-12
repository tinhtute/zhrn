#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash selfgen.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
printf '*.rs linguist-generated\n' >"$REPO/.gitattributes"
seq 1 500 >"$REPO/src/big.rs"
commit
