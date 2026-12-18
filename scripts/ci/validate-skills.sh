#!/bin/bash
# validate-skills.sh - run validate-skill.sh over every tracked SKILL.md.
#
# CI entrypoint for .github/workflows/skills-ci.yml. With no arguments it checks
# every `git ls-files '*SKILL.md'` except the committed bad fixture under
# scripts/ci/fixtures/, after the metadata fixtures in scripts/ci/fixtures/skills.bundle; with arguments it checks exactly those files (the
# workflow uses that to prove a bad fixture fails). Exit 1 if any skill has an
# error; warnings print but never fail.
#
# Length caps (owner decision, 2026-12-18), in rendered lines: the lines of the
# SKILL.md body after the closing frontmatter `---`, blank lines included.
# Above SOFT_CAP warns; above HARD_CAP fails. With no arguments the fixtures in
# scripts/ci/fixtures/skill-cap/ prove both: soft-cap must warn and pass,
# hard-cap must fail.
SOFT_CAP=100
HARD_CAP=160

set -euo pipefail
cd "$(dirname "$0")/../.."

fixture_failed=()

body_lines() { # <SKILL.md>: lines after the frontmatter, blank lines included
  awk 'NR == 1 && /^---$/ { fm = 1; next } fm && /^---$/ { fm = 0; next } !fm { n++ } END { print n + 0 }' "$1"
}
cap() { # <SKILL.md>: warn above SOFT_CAP; print an error and return 1 above HARD_CAP
  local n
  n=$(body_lines "$1")
  if [ "$n" -gt "$HARD_CAP" ]; then
    echo "❌ $1: $n rendered lines, above the hard cap of $HARD_CAP"; return 1
  fi
  if [ "$n" -gt "$SOFT_CAP" ]; then
    echo "⚠️  $1: $n rendered lines, above the soft cap of $SOFT_CAP"
  fi
}
if [ "$#" -gt 0 ]; then
  files=("$@")
else
  # Pin the metadata policy: every committed bad fixture must fail, every good one pass.
  fx_tmp=$(mktemp -d)
  trap 'rm -rf "$fx_tmp"' EXIT
  perl scripts/ci/bundle.pl unpack scripts/ci/fixtures/skills.bundle "$fx_tmp/src"
  for d in "$fx_tmp"/src/bad-skill-metadata-* "$fx_tmp"/src/bad-skill-toplevel-* "$fx_tmp"/src/bad-skill-link-*; do
    mkdir -p "$fx_tmp/$(basename "$d")"
    cp "$d/SKILL.bad.md" "$fx_tmp/$(basename "$d")/SKILL.md"
    if bash scripts/ci/validate-skill.sh "$fx_tmp/$(basename "$d")/SKILL.md" >/dev/null 2>&1; then
      echo "❌ fixture accepted but must fail: $(basename "$d")"; fixture_failed+=("$d")
    fi
  done
  for d in "$fx_tmp"/src/good-skill-metadata-*; do
    if ! bash scripts/ci/validate-skill.sh "$d/SKILL.md" >/dev/null 2>&1; then
      echo "❌ fixture rejected but must pass: $(basename "$d")"; fixture_failed+=("$d")
    fi
  done
  out=$(cap scripts/ci/fixtures/skill-cap/soft-cap/SKILL.md) && [[ $out == *"soft cap"* ]] ||
    { echo "❌ cap fixture must warn and pass: soft-cap"; fixture_failed+=(soft-cap); }
  if cap scripts/ci/fixtures/skill-cap/hard-cap/SKILL.md >/dev/null; then
    echo "❌ cap fixture accepted but must fail: hard-cap"; fixture_failed+=(hard-cap)
  fi
  files=()
  while IFS= read -r f; do files+=("$f"); done < <(git ls-files '*SKILL.md' | grep -v '^scripts/ci/fixtures/')
fi

if [ "${#files[@]}" -eq 0 ]; then
  echo "❌ no SKILL.md files to validate"
  exit 1
fi

failed=()
for f in "${files[@]}"; do
  ok=1
  bash scripts/ci/validate-skill.sh "$f" || ok=0
  cap "$f" || ok=0
  [ "$ok" -eq 1 ] || failed+=("$f")
done

echo ""
if [ "${#fixture_failed[@]}" -gt 0 ]; then
  echo "❌ ${#fixture_failed[@]} metadata fixture(s) gave the wrong result"
  exit 1
fi
if [ "${#failed[@]}" -gt 0 ]; then
  echo "❌ ${#failed[@]} of ${#files[@]} skill(s) failed:"
  printf '  %s\n' "${failed[@]}"
  exit 1
fi
echo "✅ ${#files[@]} skill(s) valid"
