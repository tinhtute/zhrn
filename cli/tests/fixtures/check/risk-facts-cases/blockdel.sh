#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash blockdel.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
on_base bash_fixture scripts/ci/test-x.sh one two
bash_fixture scripts/ci/test-x.sh one
commit
