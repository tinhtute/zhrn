#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash exempt.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo "$(printf -- '- Always-review paths: .github/**, cli/Cargo.toml\n- Review-exempt paths: .github/dependabot.yml, cli/Cargo.toml, cli/Cargo.lock')"
mkdir -p "$REPO/.github" "$REPO/cli"
printf 'version: 2\n' >"$REPO/.github/dependabot.yml"
printf '[package]\n' >"$REPO/cli/Cargo.toml"
printf 'x\n' >"$REPO/cli/Cargo.lock"
commit
