#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash missingarg.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
