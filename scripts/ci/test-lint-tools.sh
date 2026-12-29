#!/usr/bin/env bash
# test-lint-tools.sh - knip (unused code in cli/), shellcheck (shell scripts) and actionlint (workflows).
#
# Usage: bash scripts/ci/test-lint-tools.sh
#
# Each tool must pass on this checkout and fail on a scratch copy with one planted problem of its kind.
# Pinned: knip in cli/bun.lock, the two below by version and hash. They are kept in ${XDG_CACHE_HOME:-~/.cache}/zstack-cli-lint.
# Needs bun with `bun install` done in cli/, python3 with pip (shellcheck) and go (actionlint).
# Exit codes: 0 pass, 1 a tool failed or missed a planted problem, 3 a tool cannot be installed.

set -euo pipefail
export LC_ALL=C
# Run from inside a Git hook, the caller's GIT_* would steer the scratch copy.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

SHELLCHECK=0.12.0.1
# The wheels of PyPI's shellcheck-py: macOS x86_64, macOS arm64, Linux x86_64.
SHELLCHECK_HASHES=(
  ba81508debf530849fbfdf0abb97490ca42a5a88b4bb46372dd38f1079096be5
  f0c890c1a63ac690b570c3e84c8e9f4d37cf82dd0e8166c81ffd99287f9486c7
  31ffd1104e3855bcb4801325d499bc132128830dd45d32cb867885123b9aa0ef
)
ACTIONLINT=v1.7.12 # go checks the module against sum.golang.org

HERE=$(cd "$(dirname "$0")/../.." && pwd)
BIN=${XDG_CACHE_HOME:-$HOME/.cache}/zstack-cli-lint/$SHELLCHECK-$ACTIONLINT
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
cannot() { echo "error: $*" >&2; exit 3; }

mkdir -p "$BIN"
if [ ! -x "$BIN/shellcheck" ]; then
  printf 'shellcheck-py==%s' "$SHELLCHECK" >"$WORK/pins"
  printf ' --hash=sha256:%s' "${SHELLCHECK_HASHES[@]}" >>"$WORK/pins"
  python3 -m pip download -q --no-deps --only-binary :all: --require-hashes -r "$WORK/pins" -d "$WORK/wheel" || cannot "shellcheck-py $SHELLCHECK did not install"
  python3 -I -m zipfile -e "$WORK"/wheel/*.whl "$WORK/wheel"
  install -m 755 "$WORK"/wheel/*.data/scripts/shellcheck "$BIN/shellcheck"
fi
if [ ! -x "$BIN/actionlint" ]; then
  command -v go >/dev/null || cannot "actionlint needs go on PATH"
  GOBIN=$BIN go install "github.com/rhysd/actionlint/cmd/actionlint@$ACTIONLINT" || cannot "actionlint $ACTIONLINT did not install"
fi
[ -x "$HERE/cli/node_modules/.bin/knip" ] || cannot "knip is missing: run bun install --frozen-lockfile in cli/"

# lint TOOL ROOT: exit 0 when the tool finds nothing in ROOT.
lint() {
  cd "$2"
  case "$1" in
    knip) cd cli && bun --bun node_modules/.bin/knip --no-progress ;;
    # Fixtures hold broken and partial scripts on purpose. Warnings and errors count, style does not.
    shellcheck) git ls-files -co --exclude-standard -z -- '*.sh' ':!*/fixtures/*' | xargs -0 "$BIN/shellcheck" -S warning ;;
    actionlint) SHELLCHECK_OPTS='-S warning' "$BIN/actionlint" -shellcheck "$BIN/shellcheck" .github/workflows/*.yml ;;
  esac
}

bad=0
copy=$WORK/copy
mkdir -p "$copy/cli" "$copy/.github/workflows" "$copy/scripts"
cp -R "$HERE"/cli/{src,scripts,tests,docs,package.json,tsconfig.json,knip.jsonc} "$copy/cli/"
ln -s "$HERE/cli/node_modules" "$copy/cli/node_modules"
git -C "$copy" init -q
printf 'export const planted = 1\n' >"$copy/cli/src/planted.ts"
printf '#!/usr/bin/env bash\nplanted=1\n' >"$copy/scripts/planted.sh"
printf 'on: push\njobs:\n  planted:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ${{ planted.name }}\n' >"$copy/.github/workflows/planted.yml"

for tool in knip shellcheck actionlint; do
  if out=$(lint "$tool" "$HERE" 2>&1); then echo "PASS  $tool: nothing found"; else echo "FAIL  $tool on this checkout:"; echo "$out"; bad=1; fi
  if out=$(lint "$tool" "$copy" 2>&1); then echo "FAIL  $tool missed the planted problem"; bad=1
  elif [[ "$out" == *planted* ]]; then echo "PASS  $tool: finds the planted problem"
  else echo "FAIL  $tool failed on the copy without naming the planted problem:"; echo "$out"; bad=1; fi
done
exit "$bad"
