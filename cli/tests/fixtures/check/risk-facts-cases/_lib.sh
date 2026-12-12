# Shared helpers for the risk-facts recipes (copied from scripts/ci/test-risk-facts.sh
# at cffaa3bd756b93feef7df5913f4bb09d21c4a930). A recipe is run as
#   REPO=<existing empty directory> bash <recipe>.sh
# and leaves REPO a Git repository with branch `change` checked out.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

g() {
  git -C "$REPO" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false \
    -c core.hooksPath=/dev/null "$@"
}

# new_repo [AGENTS_ALWAYS_REVIEW_LINE]: repo with one base commit on main, then branch change.
new_repo() {
  g init -q -b main
  printf '# Agents\n' >"$REPO/AGENTS.md"
  if [ -n "${1:-}" ]; then printf '\n## Unattended Shipping\n\n%s\n' "$1" >>"$REPO/AGENTS.md"; fi
  mkdir -p "$REPO/src"
  printf 'fn main() {}\n' >"$REPO/src/main.rs"
  g add -A
  g commit -q -m base
  g checkout -q -b change
}

commit() {
  g add -A
  g commit -q -m change
}

# on_base CMD...: run CMD on main, commit it as base, recreate the change branch.
on_base() {
  g checkout -q main
  "$@"
  g add -A
  g commit -q -m "base fixture"
  g checkout -q -B change
}

rust_tests() { # <file>: one test function with two assertions
  printf '#[test]\nfn t() {\n    assert_eq!(1, 1);\n    assert_eq!(2, 2);\n}\n' >"$REPO/$1"
}

bash_fixture() { # <file> <case>...: one ok/bad block per case
  local f=$1 c
  shift
  mkdir -p "$(dirname "$REPO/$f")"
  : >"$REPO/$f"
  for c in "$@"; do
    printf '[ -n "%s" ] &&\n\tok "%s" ||\n\tbad "%s"\n' "$c" "$c" "$c" >>"$REPO/$f"
  done
}
