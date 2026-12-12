#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash skip.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
# marker text is assembled so this recipe's own diff carries no skip marker
printf '#[test]\n#[%s]\nfn slow() {}\n' ignore >>"$REPO/src/main.rs"
printf 'exit(1)\n%s("later", () => {})\n' xit >"$REPO/src/a.js"
printf 'Add `#[%s]` to skip.\n' ignore >"$REPO/NOTES.md"
commit
