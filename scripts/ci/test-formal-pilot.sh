#!/usr/bin/env bash
# The formal-gate pilot checks (plan formal-gate, R10) and the triage report check (R11).
#
# Usage: bash scripts/ci/test-formal-pilot.sh [--only PATTERN]...
#        bash scripts/ci/test-formal-pilot.sh --check-report [--readme PATH] [--src-list FILE | --fragment]
#   default         run every check under cli/tests/formal/<module>/ (not _lib):
#                     *.fc.ts  fast-check   bun --bun <file>; exit 0 pass, 10 violation
#                     *.tlats  TLA-ts       assembled to <stem>.tla.ts, then tla; exit 0 pass, 12 violation
#                     *.tla    TLA-ts       with its <stem>.cfg; exit 0 pass, 12 violation
#                   A stem ending in _broken must report a violation, any other must pass;
#                   every pass check needs its _broken sibling and the reverse.
#                   A file with a `// @local-only <reason>` line is skipped unless FORMAL_LOCAL=1.
#                   One line per check, then the total wall time.
#   --only PATTERN  run only the modules whose directory name matches the shell pattern;
#                   repeatable; a pattern that matches no module fails.
#   --check-report  check .monows/research/tla-ts/README.md (or --readme PATH): one Triage
#                   row per file `git ls-files cli/src` lists and a Results row for every
#                   fits cell; --src-list FILE replaces that listing (fixtures), --fragment
#                   skips the one-row-per-file check (a module fragment).
# Each check runs in its own temp dir (TLA-ts writes *_TTrace_* files into its cwd).
# FORMAL_CHECK_TIMEOUT per check, default 120 s; FORMAL_BUDGET total, default 240 s.
# Needs bun, perl (timing) and the cli/ devDependencies (bun install in cli/). Layout: cli/tests/formal/_lib/CONVENTIONS.md.
# Exit: 0 pass; 1 a check mismatched, the report fails, or the budget is exceeded; 2 usage; 3 cannot run.
set -euo pipefail
export LC_ALL=C

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
# Run as a proof from inside a Git hook, the caller's GIT_DIR/GIT_INDEX_FILE would
# steer the fixture repositories' git commands into the calling repository.
# shellcheck disable=SC2046
unset $(git -C "$ROOT" rev-parse --local-env-vars)
CLI=$ROOT/cli
FORMAL=$CLI/tests/formal
MODE=run
README=$ROOT/.monows/research/tla-ts/README.md
FRAGMENT=0
SRC_LIST=
ONLY=()

while [ $# -gt 0 ]; do
  case "$1" in
    -h | --help) sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    --only) [ $# -ge 2 ] && [ -n "$2" ] || { echo "error: --only needs a module pattern" >&2; exit 2; }; ONLY+=("$2"); shift ;;
    --check-report) MODE=report ;;
    --readme) [ $# -ge 2 ] || { echo "error: --readme needs a path" >&2; exit 2; }; README=$2; shift ;;
    --fragment) FRAGMENT=1 ;;
    --src-list) [ $# -ge 2 ] || { echo "error: --src-list needs a file" >&2; exit 2; }; SRC_LIST=$2; shift ;;
    *) echo "error: unknown argument '$1'" >&2; exit 2 ;;
  esac
  shift
done
if [ "$MODE" = run ] && { [ "$FRAGMENT" = 1 ] || [ -n "$SRC_LIST" ] || [ "$README" != "$ROOT/.monows/research/tla-ts/README.md" ]; }; then
  echo "error: --readme, --src-list and --fragment go with --check-report" >&2; exit 2
fi
if [ "$MODE" = report ] && [ ${#ONLY[@]} -gt 0 ]; then echo "error: --only does not go with --check-report" >&2; exit 2; fi

cannot() { echo "error: $*" >&2; exit 3; }
command -v bun >/dev/null || cannot "bun is not on PATH"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

if [ "$MODE" = report ]; then
  if [ "$FRAGMENT" = 1 ]; then
    bun --bun "$FORMAL/_lib/report.ts" "$README" --fragment
    exit $?
  fi
  if [ -n "$SRC_LIST" ]; then cp "$SRC_LIST" "$WORK/src.txt"; else git -C "$ROOT" ls-files cli/src > "$WORK/src.txt"; fi
  [ -s "$WORK/src.txt" ] || cannot "git ls-files cli/src listed nothing"
  bun --bun "$FORMAL/_lib/report.ts" "$README" --src-list "$WORK/src.txt"
  exit $?
fi

TLA=$CLI/node_modules/.bin/tla
for bin in "$TLA" "$CLI/node_modules/fast-check/package.json"; do
  [ -e "$bin" ] || cannot "$bin is missing: run bun install in cli/"
done
export TMPDIR=$WORK
TIMEOUT=${FORMAL_CHECK_TIMEOUT:-120}
BUDGET=${FORMAL_BUDGET:-240}
if command -v timeout >/dev/null; then LIMIT=(timeout "$TIMEOUT"); else LIMIT=(env); fi
now() { perl -MTime::HiRes=time -e 'printf "%.3f\n", time'; }

# directive NAME FILE: the argument of the file's `// @NAME` line, following @base once.
directive() {
  local v base
  v=$(sed -n "s|^// @$1 *||p" "$2" | head -n 1)
  if [ -z "$v" ]; then
    base=$(sed -n 's|^// @base *||p' "$2" | head -n 1)
    [ -n "$base" ] && v=$(sed -n "s|^// @$1 *||p" "$(dirname "$2")/$base" | head -n 1)
  fi
  printf '%s' "$v"
}

# run_check FILE DIR: prints pass, violation or error:<why>; the tool output goes to DIR/out.
run_check() {
  local f=$1 d=$2 rc=0 out
  case "$f" in
    *.fc.ts)
      (cd "$CLI" && "${LIMIT[@]}" bun --bun "$f") > "$d/out" 2>&1 || rc=$?
      case $rc in 0) echo pass ;; 10) echo violation ;; *) echo "error:rc=$rc" ;; esac ;;
    *.tlats | *.tla)
      if [ "${f##*.}" = tlats ]; then
        out=$(bun --bun "$FORMAL/_lib/assemble.ts" "$f" "$d" 2> "$d/out") || { echo "error:assemble"; return; }
      else
        [ -f "${f%.tla}.cfg" ] || { echo "error:no ${f%.tla}.cfg" >"$d/out"; echo "error:no-cfg"; return; }
        cp "$f" "${f%.tla}.cfg" "$d/" && out=$d/$(basename "$f")
      fi
      (cd "$d" && "${LIMIT[@]}" bun --bun "$TLA" "$(basename "$out")") >> "$d/out" 2>&1 || rc=$?
      if [ $rc = 0 ] && grep -q 'No error has been found' "$d/out"; then echo pass
      elif [ $rc = 12 ]; then echo violation
      else echo "error:rc=$rc"; fi ;;
  esac
}

tool_of() { case "$1" in *.fc.ts) echo fast-check ;; *) echo tla-ts ;; esac; }
stem_of() { local b; b=$(basename "$1"); case "$b" in *.fc.ts) echo "${b%.fc.ts}" ;; *) echo "${b%.*}" ;; esac; }

CHECKS=()
while IFS= read -r f; do CHECKS+=("$f"); done < <(
  find "$FORMAL" -mindepth 2 -maxdepth 2 -type f \( -name '*.fc.ts' -o -name '*.tlats' -o -name '*.tla' \) \
    -not -path "$FORMAL/_lib/*" | sort)
[ ${#CHECKS[@]} -gt 0 ] || { echo "FAIL: no checks found under $FORMAL"; exit 1; }

if [ ${#ONLY[@]} -gt 0 ]; then
  KEPT=()
  for f in "${CHECKS[@]}"; do
    for p in "${ONLY[@]}"; do
      # shellcheck disable=SC2254 # the pattern is meant to match as a glob
      case "$(basename "$(dirname "$f")")" in $p) KEPT+=("$f"); break ;; esac
    done
  done
  for p in "${ONLY[@]}"; do
    hit=0
    for f in "${CHECKS[@]}"; do
      # shellcheck disable=SC2254
      case "$(basename "$(dirname "$f")")" in $p) hit=1; break ;; esac
    done
    [ $hit = 1 ] || { echo "FAIL: --only '$p' matches no module under $FORMAL"; exit 1; }
  done
  CHECKS=("${KEPT[@]}")
fi

START=$(now)
FAILED=0
BAD=()
SKIPPED=0
T_fc=0 T_tla=0
for f in "${CHECKS[@]}"; do
  rel=${f#"$FORMAL"/}
  tool=$(tool_of "$f")
  stem=$(stem_of "$f")
  ext=${f#"$(dirname "$f")/$stem"}
  if [ "${stem%_broken}" != "$stem" ]; then expect=violation; sib=$(dirname "$f")/${stem%_broken}$ext
  else expect=pass; sib=$(dirname "$f")/${stem}_broken$ext; fi
  if [ ! -f "$sib" ]; then
    echo "FAIL $tool $rel: no sibling ${sib#"$FORMAL"/} (each pass check needs a _broken variant and the reverse)"
    FAILED=1; BAD+=("$rel"); continue
  fi
  reason=$(directive local-only "$f")
  if [ -n "$reason" ] && [ "${FORMAL_LOCAL:-0}" != 1 ]; then
    echo "SKIP $tool $rel local-only: $reason"; SKIPPED=$((SKIPPED + 1)); continue
  fi
  d=$(mktemp -d "$WORK/check.XXXXXX")
  t0=$(now)
  got=$(run_check "$f" "$d")
  dt=$(perl -e "printf '%.2f', $(now) - $t0")
  case $tool in
    fast-check) T_fc=$(perl -e "printf '%.2f', $T_fc + $dt") ;;
    *) T_tla=$(perl -e "printf '%.2f', $T_tla + $dt") ;;
  esac
  if [ "$got" = "$expect" ]; then
    echo "PASS $tool $rel expect=$expect got=$got ${dt}s"
  else
    echo "FAIL $tool $rel expect=$expect got=$got ${dt}s"
    tail -n 15 "$d/out" | sed 's/^/    /'
    FAILED=1; BAD+=("$rel ($got)")
  fi
done
TOTAL=$(perl -e "printf '%.2f', $(now) - $START")
echo "time: fast-check ${T_fc}s, tla-ts ${T_tla}s, total ${TOTAL}s (budget ${BUDGET}s)"
if perl -e "exit($TOTAL > $BUDGET ? 0 : 1)"; then echo "FAIL: wall time ${TOTAL}s exceeds ${BUDGET}s"; FAILED=1; fi
# Last, so a wrapper that shows only the tail still names the check that failed.
[ ${#BAD[@]} = 0 ] || echo "failed: ${BAD[*]}"
[ $FAILED = 0 ] && echo "formal pilot: $((${#CHECKS[@]} - SKIPPED)) checks as expected, $SKIPPED skipped local-only"
exit $FAILED
