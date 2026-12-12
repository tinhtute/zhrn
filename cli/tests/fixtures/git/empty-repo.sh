#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash empty-repo.sh -> repo with nothing staged.
set -euo pipefail
git -C "$REPO" init -q
