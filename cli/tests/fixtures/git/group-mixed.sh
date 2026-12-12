#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash group-mixed.sh -> repo with package.json, README.md and src/app.js staged.
set -euo pipefail
git -C "$REPO" init -q
mkdir "$REPO/src"
echo '{}' >"$REPO/package.json"
echo '# d' >"$REPO/README.md"
echo 'x' >"$REPO/src/app.js"
git -C "$REPO" add -A
