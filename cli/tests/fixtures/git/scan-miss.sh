#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash scan-miss.sh -> repo with one clean staged file.
set -euo pipefail
git -C "$REPO" init -q
echo "hello world" >"$REPO/a.txt"
git -C "$REPO" add a.txt
