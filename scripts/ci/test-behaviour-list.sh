#!/usr/bin/env bash
# test-behaviour-list.sh - the behaviours the rewrite must keep are listed, frozen and checked.
#
# Usage:
#   bash scripts/ci/test-behaviour-list.sh [--base REV]   the module table, the frozen answers, the size of cli/src
#                                                         and the recorded commands
#   bash scripts/ci/test-behaviour-list.sh --all          the same, then the plan replay, the risk replay and the
#                                                         plan rules (needs full history)
#   bash scripts/ci/test-behaviour-list.sh --table-selftest | --frozen-selftest | --size-selftest
#
# The list is .monows/research/zhrn-autopilot-fde/modules.md:
#   Modules              one row per file in cli/src and scripts: behaviours, a check that exists, a verdict
#   Allowed differences  a diff that changes cli/src and a recorded answer needs a new row naming the answer
#   Size overruns        lines allowed above the ceiling while the named path exists
# Recorded answers: commands.expected.json, cli/tests/fixtures/check, the plan rules (id, group, statement),
# and the pins of the two replays. Adding an answer is free; changing or removing one is not.
#
# The diff runs from REV, by default the merge base with origin/master (else master), to the working tree.
# On a stacked branch pass the merge base with the PR's base branch: master may not hold the recorded answers yet.
# Exit codes: 0 pass, 1 a check failed, 2 usage error or no base to compare with.

set -euo pipefail
export LC_ALL=C
# Run from inside a Git hook, the caller's GIT_* would steer the fixture repos.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

HERE=$(cd "$(dirname "$0")/../.." && pwd)
LIST=.monows/research/zhrn-autopilot-fde/modules.md
CEILING=11094
COMMANDS=cli/tests/replay/commands.expected.json
GOLDENS=cli/tests/fixtures/check
RULES=scripts/ci/plan-invariants.tsv

usage() { sed -n '4,9p' "$HERE/scripts/ci/test-behaviour-list.sh" | sed 's/^# \{0,1\}//'; }

# files ROOT DIR...: tracked and new files that exist, sorted.
files() {
  local root=$1 path
  shift
  git -C "$root" ls-files -co --exclude-standard -- "$@" | sort -u | while IFS= read -r path; do
    if [ -f "$root/$path" ]; then printf '%s\n' "$path"; fi
  done
}

# table HEADING: the body rows of the table under "## HEADING" on stdin, tab-separated, code marks kept.
table() {
  awk -v want="## $1" '
    /^## / { on = ($0 == want); n = 0; next }
    on && /^\|/ {
      if (++n <= 2) next
      sub(/^\|[ \t]*/, ""); sub(/[ \t]*\|[ \t]*$/, ""); gsub(/[ \t]*\|[ \t]*/, "\t"); print
    }'
}

# ── R4: one row per file ──────────────────────────────────────────────────────

check_table() {
  local root=$1 failed=0 path does check verdict extra cited found
  local rows
  rows=$(table Modules <"$root/$LIST")
  while IFS= read -r path; do
    found=$(printf '%s\n' "$rows" | awk -F'\t' -v p="\`$path\`" '$1 == p' | grep -c . || true)
    if [ "$found" != 1 ]; then echo "FAIL  $path: $found rows in $LIST, needs 1"; failed=1; fi
  done < <(files "$root" cli/src scripts)
  while IFS=$'\t' read -r path does check verdict extra; do
    path=${path//\`/}
    if [ ! -f "$root/$path" ]; then echo "FAIL  $path: has a row but no file"; failed=1; fi
    if [ -z "$does" ] || [ "$does" = - ]; then echo "FAIL  $path: names no behaviour"; failed=1; fi
    case "$verdict" in keep | delete | rewrite) ;; *) echo "FAIL  $path: verdict must be keep, delete or rewrite, got '$verdict'"; failed=1 ;; esac
    if [ -n "$extra" ]; then echo "FAIL  $path: the row has more than 4 cells"; failed=1; fi
    found=0
    while IFS= read -r cited; do
      if [ -f "$root/$cited" ]; then found=1; else echo "FAIL  $path: its check $cited does not exist"; failed=1; fi
    done < <(printf '%s\n' "$check" | grep -oE '`[^` ]*/[^` ]*`' | tr -d '`' || true)
    if [ "$found" = 0 ]; then echo "FAIL  $path: names no check"; failed=1; fi
  done < <(printf '%s\n' "$rows")
  return "$failed"
}

# ── R5: recorded answers are frozen ───────────────────────────────────────────

# show ROOT REV PATH: the file at REV, or in the working tree when REV is "-"; empty when absent.
show() {
  if [ "$2" = - ]; then
    if [ -f "$1/$3" ]; then cat "$1/$3"; fi
  elif git -C "$1" cat-file -e "$2:$3" 2>/dev/null; then
    git -C "$1" show "$2:$3"
  fi
}

# answers ROOT REV: "key<TAB>content" per recorded answer, sorted.
answers() {
  local root=$1 rev=$2 path
  {
    show "$root" "$rev" "$COMMANDS" | awk '
      /^ "[^"]+": \{/ { if (key != "") print "command:" key "\t" body; key = $1; gsub(/[":]/, "", key); body = ""; next }
      /^ ?\},?$/ { next }
      key != "" { body = body $0 "\\n" }
      END { if (key != "") print "command:" key "\t" body }'
    if [ "$rev" = - ]; then
      files "$root" "$GOLDENS" | while IFS= read -r path; do printf 'golden:%s\t%s\n' "${path#"$GOLDENS"/}" "$(git -C "$root" hash-object -- "$path")"; done
    else
      git -C "$root" ls-tree -r "$rev" -- "$GOLDENS" | awk -v d="$GOLDENS/" '{ sub(/^[0-9]+ blob /, ""); sha = $1; sub(/^[^\t]*\t/, ""); print "golden:" substr($0, length(d) + 1) "\t" sha }'
    fi
    show "$root" "$rev" "$RULES" | awk -F'\t' '!/^#/ && NF > 1 && $1 != "id" { print "rule:" $1 "\t" $2 " " $3 }'
    show "$root" "$rev" cli/tests/replay/plan-history.ts | sed -nE 's/^const (BASELINE|COMMITS|BLOBS) = (.*)$/replay:\1	\2/p'
    show "$root" "$rev" cli/tests/replay/risk-history.ts | sed -nE 's/^const (DEPENDENCY_BUMPS) = (.*)$/replay:\1	\2/p'
  } | sort
}

check_frozen() {
  local root=$1 base=$2 failed=0 key changed allowed src
  # JSON keeps the last of two equal keys, so the old answer above a new one would hide the change.
  while IFS= read -r key; do
    echo "FAIL  $key: recorded twice"
    failed=1
  done < <(answers "$root" - | cut -f1 | uniq -d)
  if [ -z "$(show "$root" "$base" "$COMMANDS")" ]; then
    echo "warning: ${base:0:8} holds no recorded answers of the commands, so a changed one passes; on a stacked branch pass --base with the merge base of the PR"
  fi
  src=$({ git -C "$root" diff --name-only "$base" -- cli/src; git -C "$root" ls-files -o --exclude-standard -- cli/src; } | head -1)
  changed=$(comm -23 <(answers "$root" "$base") <(answers "$root" -) | cut -f1 | sort -u)
  if [ -z "$src" ] || [ -z "$changed" ]; then return "$failed"; fi
  # A row the base already had was spent by the diff that added it.
  allowed=$(comm -13 <(show "$root" "$base" "$LIST" | table 'Allowed differences' | sort) <(table 'Allowed differences' <"$root/$LIST" | sort) |
    awk -F'\t' '$2 != "" && $2 != "-" { gsub(/`/, "", $1); print $1 }')
  while IFS= read -r key; do
    if ! grep -qxF -- "$key" <<<"$allowed"; then
      echo "FAIL  $key: the recorded answer changed beside $src; keep the answer, or add a row with its reason to Allowed differences in $LIST"
      failed=1
    fi
  done < <(printf '%s\n' "$changed")
  return "$failed"
}

# ── R6: the size of cli/src ───────────────────────────────────────────────────

# lines ROOT PATH: lines in the files under PATH.
lines() { files "$1" "$2" | while IFS= read -r path; do cat "$1/$path"; done | wc -l | tr -d ' '; }

check_size() {
  local root=$1 ceiling=$2 have allowed=0 path count reason payer real
  have=$(lines "$root" cli/src)
  while IFS=$'\t' read -r path count reason payer; do
    if [ -z "$path" ]; then continue; fi
    path=${path//\`/}
    if ! [[ "$count" =~ ^[0-9]+$ ]] || [ -z "$reason" ] || [ "$reason" = - ] || [ -z "$payer" ] || [ "$payer" = - ]; then
      echo "FAIL  size overrun $path: needs a line count, a reason and the PR that pays it back"
      return 1
    fi
    real=$(lines "$root" "${path%/}")
    allowed=$((allowed + (count < real ? count : real)))
  done < <(table 'Size overruns' <"$root/$LIST")
  if [ "$have" -gt $((ceiling + allowed)) ]; then
    echo "FAIL  cli/src has $have lines; the ceiling is $ceiling plus $allowed listed. Remove code, or list the overrun in $LIST"
    return 1
  fi
  echo "ok    cli/src has $have lines (ceiling $ceiling plus $allowed listed)"
}

# ── Self-tests: throwaway repositories, each with a rejected case ─────────────

T=''
cleanup() { if [ -n "$T" ]; then rm -rf "$T"; fi; }
trap cleanup EXIT
bad=0

fixture() {
  # The caller's settings (commit.gpgsign, core.hooksPath) must not reach the fixture.
  export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
  T=$(mktemp -d)
  git -C "$T" init -q -b master
  git -C "$T" config user.name t
  git -C "$T" config user.email t@example.invalid
  mkdir -p "$T/cli/src" "$T/scripts" "$T/cli/tests/replay" "$T/$GOLDENS" "$T/$(dirname "$LIST")"
  printf 'a\nb\n' >"$T/cli/src/a.ts"
  printf 'x\n' >"$T/scripts/x.sh"
  printf '{\n "one": {\n  "rc": 0\n },\n "two": {\n  "rc": 1\n }\n}\n' >"$T/$COMMANDS"
  printf 'golden\n' >"$T/$GOLDENS/risk-1.json"
  {
    printf '# list\n\n## Modules\n\n| File | Behaviour | Check | Verdict |\n|---|---|---|---|\n'
    printf '| `cli/src/a.ts` | adds | `scripts/x.sh` | keep |\n| `scripts/x.sh` | runs | `scripts/x.sh` | keep |\n'
    printf '\n## Allowed differences\n\n| Key | Reason | PR |\n|---|---|---|\n'
    printf '\n## Size overruns\n\n| Path | Lines | Reason | Paid back by |\n|---|---|---|---|\n'
  } >"$T/$LIST"
  git -C "$T" add -A
  git -C "$T" commit -q -m base
}

# expect pass|TEXT NAME COMMAND...: the command passes without a warning, or fails with TEXT in its output.
# A TEXT that starts with "warning:" goes with exit 0, one that starts with "usage:" with exit 2.
expect() {
  local want=$1 name=$2 out rc=0 code=1
  shift 2
  case "$want" in pass | warning:*) code=0 ;; usage:*) code=2 ;; esac
  out=$("$@" 2>&1) || rc=$?
  if [ "$rc" = "$code" ] && if [ "$want" = pass ]; then [[ "$out" != *warning:* ]]; else [[ "$out" == *"$want"* ]]; fi; then
    echo "PASS  $name"
  else
    echo "FAIL  $name: exit $rc: $out"
    bad=1
  fi
  git -C "$T" reset -q --hard
  git -C "$T" clean -qfd
}

# put FILE FROM TO: replace the first line equal to FROM.
put() {
  # The environment, not -v: BSD awk refuses a newline in a -v value.
  from=$2 to=$3 awk '!done && $0 == ENVIRON["from"] { print ENVIRON["to"]; done = 1; next } { print } END { exit !done }' "$T/$1" >"$T/put.tmp"
  mv "$T/put.tmp" "$T/$1"
}
allow() { awk -v row="$1" '{ print } /^\| Key/ { on = 1; next } on { print row; on = 0 }' "$T/$LIST" >"$T/put.tmp" && mv "$T/put.tmp" "$T/$LIST"; }
overrun() { printf '%s\n' "$1" >>"$T/$LIST"; }

table_selftest() {
  local row='| `cli/src/a.ts` | adds | `scripts/x.sh` | keep |'
  fixture
  expect pass 'accepted: every file has a full row' check_table "$T"
  echo new >"$T/cli/src/b.ts"
  expect 'cli/src/b.ts: 0 rows' 'refused: a file without a row' check_table "$T"
  put "$LIST" "$row" "$row"$'\n'"$row"
  expect 'cli/src/a.ts: 2 rows' 'refused: a file with two rows' check_table "$T"
  rm "$T/scripts/x.sh"
  expect 'has a row but no file' 'refused: a row without a file' check_table "$T"
  put "$LIST" "$row" '| `cli/src/a.ts` | adds | none | keep |'
  expect 'names no check' 'refused: a row without a check' check_table "$T"
  put "$LIST" "$row" '| `cli/src/a.ts` | adds | `scripts/gone.sh` | keep |'
  expect 'scripts/gone.sh does not exist' 'refused: a check that does not exist' check_table "$T"
  put "$LIST" "$row" '| `cli/src/a.ts` | - | `scripts/x.sh` | keep |'
  expect 'names no behaviour' 'refused: a row without a behaviour' check_table "$T"
  put "$LIST" "$row" '| `cli/src/a.ts` | adds | `scripts/x.sh` | maybe |'
  expect 'verdict must be' 'refused: an unknown verdict' check_table "$T"
}

frozen_selftest() {
  local answer='  "rc": 1' reason='| `command:two` | the message was wrong | this one |'
  fixture
  echo c >>"$T/cli/src/a.ts"
  expect pass 'accepted: code changes, answers stay' check_frozen "$T" master
  put "$COMMANDS" "$answer" '  "rc": 2'
  expect pass 'accepted: an answer changes, code stays' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" "$answer" '  "rc": 2'
  expect 'command:two: the recorded answer changed' 'refused: code and an answer change' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" "$answer" '  "rc": 2'
  allow "$reason"
  expect pass 'accepted: the same diff with a new row that gives the reason' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" "$answer" '  "rc": 2'
  allow '| `command:two` | - | this one |'
  expect 'command:two: the recorded answer changed' 'refused: the new row gives no reason' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" ' "one": {' ' "uno": {'
  allow "$reason"
  expect 'command:one: the recorded answer changed' 'refused: an answer is removed, and the row names another' check_frozen "$T" master
  echo c >"$T/cli/src/new.ts"
  echo other >"$T/$GOLDENS/risk-1.json"
  expect 'golden:risk-1.json: the recorded answer changed' 'refused: a new code file and a changed golden' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" ' "one": {' ' "zero": {'$'\n''  "rc": 0'$'\n'' },'$'\n'' "one": {'
  expect pass 'accepted: an answer is added' check_frozen "$T" master
  allow "$reason"
  git -C "$T" commit -qam 'spent row'
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" "$answer" '  "rc": 2'
  expect 'command:two: the recorded answer changed' 'refused: the row was already there before this diff' check_frozen "$T" master
  put "$COMMANDS" ' "two": {' ' "two": {'$'\n''  "rc": 1'$'\n'' },'$'\n'' "two": {'
  expect 'command:two: recorded twice' 'refused: an answer recorded twice' check_frozen "$T" master
  echo c >>"$T/cli/src/a.ts"
  put "$COMMANDS" ' }' ' }, "two": { "rc": 2 }'
  expect 'command:two: the recorded answer changed' 'refused: a new answer behind a closing brace' check_frozen "$T" master
  git -C "$T" rm -q "$COMMANDS"
  git -C "$T" commit -qm 'no answers'
  expect 'warning: master holds no recorded answers' 'warned: the base holds no recorded answers' check_frozen "$T" master
  expect 'usage: --base needs a revision' 'refused: an empty --base' bash "$HERE/scripts/ci/test-behaviour-list.sh" --base ''
}

size_selftest() {
  fixture
  expect pass 'accepted: 2 lines under a ceiling of 2' check_size "$T" 2
  echo c >>"$T/cli/src/a.ts"
  expect 'cli/src has 3 lines; the ceiling is 2' 'refused: 3 lines over a ceiling of 2' check_size "$T" 2
  echo c >>"$T/cli/src/a.ts"
  overrun '| `cli/src/a.ts` | 1 | the new parser needs it | the next PR |'
  expect pass 'accepted: the same tree with the overrun listed' check_size "$T" 2
  echo c >>"$T/cli/src/a.ts"
  overrun '| `cli/src/a.ts` | 1 | the new parser needs it | - |'
  expect 'needs a line count, a reason and the PR' 'refused: the overrun names no PR' check_size "$T" 2
  echo c >>"$T/cli/src/a.ts"
  overrun '| `cli/src/gone.ts` | 9 | it was needed once | the last PR |'
  expect 'the ceiling is 2 plus 0 listed' 'refused: the overrun names a path that is gone' check_size "$T" 2
}

# ── Main ──────────────────────────────────────────────────────────────────────

mode=check
base=''
while [ $# -gt 0 ]; do
  case "$1" in
    --all | --table-selftest | --frozen-selftest | --size-selftest) mode=${1#--}; shift ;;
    --base) [ -n "${2:-}" ] || { echo 'usage: --base needs a revision, got none' >&2; exit 2; }; base=$2; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "test-behaviour-list: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

case "$mode" in
  table-selftest) table_selftest; exit "$bad" ;;
  frozen-selftest) frozen_selftest; exit "$bad" ;;
  size-selftest) size_selftest; exit "$bad" ;;
esac

if [ -z "$base" ]; then
  for rev in origin/master master; do
    if base=$(git -C "$HERE" merge-base HEAD "$rev" 2>/dev/null); then break; fi
  done
fi
base=$(git -C "$HERE" rev-parse --verify -q "$base^{commit}") || { echo 'test-behaviour-list: no base commit; fetch master or pass --base REV' >&2; exit 2; }

# step NAME COMMAND...: one line per part, and the output of a part that fails.
step() {
  local name=$1
  shift
  if "$@"; then echo "PASS  $name"; else echo "FAIL  $name"; bad=1; fi
}
step "every file in cli/src and scripts has its row" check_table "$HERE"
step "no recorded answer changed beside cli/src since ${base:0:8}" check_frozen "$HERE" "$base"
step "cli/src is within its size" check_size "$HERE" "$CEILING"
cd "$HERE/cli"
step "every command gives its recorded answers" bun tests/replay/commands.ts
if [ "$mode" = all ]; then
  step "past plan commits give the baseline's answers" bun tests/replay/plan-history.ts
  step "the 30 risk goldens match" bun tests/replay/risk-history.ts
  step "the 55 plan rules hold" bash "$HERE/scripts/ci/test-plan-invariants.sh"
fi
exit "$bad"
