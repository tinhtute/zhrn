#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash scan-hit.sh -> repo with one staged file holding a generated key-shaped value.
# The value is built at run time (never written literally): "AKIA" + 16 generated A characters.
set -euo pipefail
secret="AKIA$(printf 'A%.0s' $(seq 16))"
git -C "$REPO" init -q
printf 'key = %s\n' "$secret" >"$REPO/cfg.txt"
git -C "$REPO" add cfg.txt
