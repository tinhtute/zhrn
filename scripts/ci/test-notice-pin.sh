#!/usr/bin/env bash
# test-notice-pin.sh - every adapted file has a complete row in skills/poteto/NOTICE.md.
#
# A row is one line of NOTICE's prose section (before the first "## " heading).
# Each adapted file below must be tracked and named, in backticks, by a row that
# carries a commit (a backticked hex sha, or the words "not recorded"), a version
# (x.y.z, or "version not recorded"), "MIT" and a "Copyright" line. Every
# path-like token a row names must be a tracked file or directory. Upstream shas
# are never resolved as git objects here: they are not objects of this repository.
#
# Usage: bash scripts/ci/test-notice-pin.sh [NOTICE.md]
# With no argument it checks the real NOTICE and first proves that every fixture
# under scripts/ci/fixtures/notice-pin/ fails. Exit 1 on any missing row or field.
set -euo pipefail
cd "$(dirname "$0")/../.."

# tracked path | the token NOTICE names it by
ADAPTED='skills/poteto/playbooks/ship.md|playbooks/ship.md
skills/poteto/playbooks/refactoring.md|refactoring.md
skills/poteto/playbooks/perf.md|perf.md
skills/poteto/playbooks/babysit.md|babysit.md
skills/poteto/playbooks/prototype.md|prototype.md
skills/poteto/playbooks/hillclimb.md|playbooks/hillclimb.md
skills/poteto/playbooks/pause.md|pause.md
skills/reason/how/SKILL.md|skills/reason/how
skills/stages/retro/references/retro.md|skills/stages/retro/references/retro.md
skills/stages/retro/references/codify.md|skills/stages/retro/references/codify.md
skills/stages/recall/SKILL.md|skills/stages/recall
skills/reason/reframe/SKILL.md|skills/reason/reframe
skills/reason/in-your-own-words/SKILL.md|skills/reason/in-your-own-words
skills/poteto/playbooks/teamwork.md|playbooks/teamwork.md
skills/poteto/playbooks/autopilot.md|autopilot.md
skills/tools/create-verify/SKILL.md|skills/tools/create-verify
skills/tools/create-verify/references/feature-map.md|references/feature-map.md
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

check() { # <NOTICE.md>: prints each problem, returns 1 if any
  local notice=$1 bad=0 rows path token row tok
  rows=$(awk '/^## /{exit} NF' "$notice")
  while IFS='|' read -r path token; do
    if ! grep -qxF "$path" <<<"$tracked"; then
      echo "❌ adapted file is not tracked: $path"; bad=1
    fi
    row=$(grep -F "\`$token\`" <<<"$rows" || true)
    if [ -z "$row" ]; then
      echo "❌ adapted file has no NOTICE row: $path (\`$token\`)"; bad=1; continue
    fi
    # shellcheck disable=SC2016 # literal backticks
    grep -qE '`[0-9a-f]{7,40}`|not recorded' <<<"$row" || { echo "❌ row for $path names no commit (sha or \"not recorded\")"; bad=1; }
    grep -qE '[0-9]+\.[0-9]+\.[0-9]+|version not recorded' <<<"$row" || { echo "❌ row for $path names no version"; bad=1; }
    grep -qw 'MIT' <<<"$row" || { echo "❌ row for $path names no license"; bad=1; }
    grep -q 'Copyright' <<<"$row" || { echo "❌ row for $path names no copyright holder"; bad=1; }
  done <<<"$ADAPTED"
  # shellcheck disable=SC2016 # literal backticks
  while IFS= read -r tok; do
    case " $UPSTREAM_PATHS " in *" $tok "*) continue ;; esac
    resolves "$tok" || { echo "❌ NOTICE row names a path that is not tracked: $tok"; bad=1; }
  done < <(printf '%s\n' "$rows" | grep -oE '`[^`]+`' | tr -d '`' |
    grep -E '^(skills/|\.claude/|playbooks/|references/)[^ ]*$|^[a-z0-9-]+\.md$' | sort -u)
  return $bad
}

if [ "$#" -gt 0 ]; then
  check "$1"; echo "✅ $1: every adapted file has a complete row"; exit 0
fi

fx_bad=0
for fx in scripts/ci/fixtures/notice-pin/*.md; do
  if check "$fx" >/dev/null; then echo "❌ fixture accepted but must fail: $fx"; fx_bad=1; fi
done
[ "$fx_bad" -eq 0 ] || exit 1
check skills/poteto/NOTICE.md
echo "✅ skills/poteto/NOTICE.md: $(printf '%s\n' "$ADAPTED" | wc -l | tr -d ' ') adapted files, each with a complete row; fixtures refused"
