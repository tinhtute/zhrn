#!/usr/bin/env bash
# test-notice-pin.sh - every adapted file has a complete row in skills/poteto-mode/NOTICE.md.
#
# A row is one line of NOTICE's prose section (before the first "## " heading);
# a clause is a part of a row split at "; " or ". " outside parentheses. Every
# path-like token a row names, in backticks, is an adapted file: it must be a
# tracked file or directory (ADAPTED below is a floor that must stay named), and
# a clause that names it must carry a commit (a backticked hex sha, or the words
# "commit not recorded"), a version (x.y.z, or "version not recorded"), "MIT" and
# a "Copyright" line. A clause that refers back with "its" or "upstream's" may
# take a field it lacks from its row's first clause, never from another clause.
# Upstream shas are never resolved as git objects here: they are not objects of
# this repository.
#
# Usage: bash scripts/ci/test-notice-pin.sh [NOTICE.md]
# With no argument it checks the real NOTICE and first proves that every fixture
# under scripts/ci/fixtures/notice-pin/ fails for its own reason only. Exit 1 on any missing row or field.
set -euo pipefail
cd "$(dirname "$0")/../.."

# tracked path | the token NOTICE names it by
ADAPTED='skills/poteto-mode/playbooks/shipping.md|playbooks/shipping.md
skills/poteto-mode/playbooks/refactoring.md|refactoring.md
skills/poteto-mode/playbooks/perf-issue.md|perf-issue.md
skills/poteto-mode/playbooks/babysit.md|babysit.md
skills/poteto-mode/playbooks/prototype.md|prototype.md
skills/poteto-mode/playbooks/hillclimb.md|playbooks/hillclimb.md
skills/poteto-mode/playbooks/pause-safely.md|pause-safely.md
skills/reason/how/SKILL.md|skills/reason/how
skills/reason/architect/SKILL.md|skills/reason/architect
skills/reason/why/SKILL.md|skills/reason/why
skills/stages/retro/references/retro.md|skills/stages/retro/references/retro.md
skills/stages/retro/references/codify.md|skills/stages/retro/references/codify.md
skills/stages/interrogate/SKILL.md|skills/stages/interrogate
skills/stages/recall/SKILL.md|skills/stages/recall
skills/reason/reframe/SKILL.md|skills/reason/reframe
skills/reason/in-your-own-words/SKILL.md|skills/reason/in-your-own-words
skills/poteto-mode/playbooks/teamwork.md|playbooks/teamwork.md
skills/stages/work/references/work-swarm.md|skills/stages/work/references/work-swarm.md
skills/poteto-mode/playbooks/autonomous-run.md|autonomous-run.md
skills/tools/create-verification-skill/SKILL.md|skills/tools/create-verification-skill
skills/tools/create-verification-skill/references/feature-map.md|references/feature-map.md
skills/tools/create-formal-verification-skill/SKILL.md|skills/tools/create-formal-verification-skill
skills/tools/deslop/SKILL.md|skills/tools/deslop
skills/tools/onboard/SKILL.md|skills/tools/onboard
.claude/skills/verify-zhrn/SKILL.md|.claude/skills/verify-zhrn
skills/stages/check/references/check-exercise.md|skills/stages/check/references/check-exercise.md'
# path-like tokens that name upstream paths, not ours
UPSTREAM_PATHS='references/feature-map-example/'

tracked=$(git ls-files)

resolves() { # <token>: a tracked file, a suffix of one, or a tracked directory
  local t=${1%/}
  awk -v t="$t" '
    $0 == t || substr($0, length($0) - length(t)) == "/" t || index($0, t "/") == 1 || index($0, "/" t "/") { found = 1; exit }
    END { exit !found }' <<<"$tracked"
}

clauses() { # <NOTICE.md>: one "row<TAB>clause<TAB>text" line per clause of the prose rows
  awk '/^## /{exit} NF {
    r++; c = 0; d = 0; cur = ""
    for (i = 1; i <= length($0); i++) {
      ch = substr($0, i, 1); nx = substr($0, i + 1, 1)
      if (ch == "(") d++; else if (ch == ")" && d > 0) d--
      if (d == 0 && (ch == ";" || ch == ".") && (nx == " " || nx == "")) {
        if (cur ~ /[^ ]/) print r "\t" ++c "\t" cur
        cur = ""; i++; continue
      }
      cur = cur ch
    }
    if (cur ~ /[^ ]/) print r "\t" ++c "\t" cur
  }' "$1"
}

# shellcheck disable=SC2016 # literal backticks
FIELDS='commit|`[0-9a-f]{7,40}`|commit not recorded
version|[0-9]+\.[0-9]+\.[0-9]+|version not recorded
license|\bMIT\b
copyright holder|Copyright'

fields() { # <clauses> <token>: prints the fields no clause naming the token carries; returns 1 if any
  local all=$1 tok=$2 r text first missing best='' name re
  while IFS=$'\t' read -r r _ text; do
    first=$(awk -F '\t' -v r="$r" '$1 == r && $2 == 1 { print $3; exit }' <<<"$all")
    missing=''
    while IFS='|' read -r name re; do
      grep -qE "$re" <<<"$text" && continue
      if grep -qE "(^| )(its|upstream's) " <<<"$text" && grep -qE "$re" <<<"$first"; then continue; fi
      missing+="${missing:+, }$name"
    done <<<"$FIELDS"
    [ -z "$missing" ] && return 0
    best=${best:-$missing}
  done < <(grep -F "\`$tok\`" <<<"$all")
  echo "$best"; return 1
}

check() { # <NOTICE.md>: prints each problem, returns 1 if any
  local notice=$1 bad=0 all path token tok miss
  all=$(clauses "$notice")
  while IFS='|' read -r path token; do
    if ! grep -qxF "$path" <<<"$tracked"; then
      echo "❌ adapted file is not tracked: $path"; bad=1
    fi
    grep -qF "\`$token\`" <<<"$all" || { echo "❌ adapted file has no NOTICE row: $path (\`$token\`)"; bad=1; }
  done <<<"$ADAPTED"
  checked=0
  # shellcheck disable=SC2016 # literal backticks
  while IFS= read -r tok; do
    case " $UPSTREAM_PATHS " in *" $tok "*) continue ;; esac
    grep -qF "\`$tok\`" <<<"$all" || continue
    checked=$((checked + 1))
    resolves "$tok" || { echo "❌ NOTICE row names a path that is not tracked: $tok"; bad=1; }
    miss=$(fields "$all" "$tok") || { echo "❌ no clause naming \`$tok\` carries: $miss"; bad=1; }
  done < <({ cut -d'|' -f2 <<<"$ADAPTED"; printf '%s\n' "$all" | grep -oE '`[^`]+`' | tr -d '`' |
    grep -E '^(skills/|\.claude/|playbooks/|references/)[^ ]*$|^[a-z0-9-]+\.md$'; } | sort -u)
  return $bad
}

if [ "$#" -gt 0 ]; then
  check "$1"; echo "✅ $1: $checked adapted paths, each with a complete row"; exit 0
fi

# shellcheck disable=SC2016 # literal backticks
expected() { # <fixture name>: the exact problems its one defect causes
  case $1 in
    borrowed-fields | unlisted-row) echo '❌ no clause naming `skills/tools/git/SKILL.md` carries: commit, version, license, copyright holder' ;;
    commit-is-version) echo '❌ no clause naming `skills/tools/onboard` carries: commit' ;;
    dropped-row) echo '❌ adapted file has no NOTICE row: skills/poteto-mode/playbooks/hillclimb.md (`playbooks/hillclimb.md`)
❌ adapted file has no NOTICE row: skills/poteto-mode/playbooks/pause-safely.md (`pause-safely.md`)' ;;
    no-commit) echo '❌ no clause naming `pause-safely.md` carries: commit
❌ no clause naming `playbooks/hillclimb.md` carries: commit' ;;
    no-copyright) echo '❌ no clause naming `skills/stages/check/references/check-exercise.md` carries: copyright holder' ;;
    untracked-path) echo '❌ NOTICE row names a path that is not tracked: playbooks/ghost.md' ;;
    *) echo "no expected message for fixture $1" ;;
  esac
}

fx_bad=0
for fx in scripts/ci/fixtures/notice-pin/*.md; do
  if got=$(check "$fx"); then echo "❌ fixture accepted but must fail: $fx"; fx_bad=1; continue; fi
  want=$(expected "$(basename "$fx" .md)")
  [ "$got" = "$want" ] || { printf '❌ %s failed for another reason; want:\n%s\ngot:\n%s\n' "$fx" "$want" "$got"; fx_bad=1; }
done
[ "$fx_bad" -eq 0 ] || exit 1
check skills/poteto-mode/NOTICE.md
echo "✅ skills/poteto-mode/NOTICE.md: $checked adapted paths, each named by a clause with a complete row; fixtures refused"
