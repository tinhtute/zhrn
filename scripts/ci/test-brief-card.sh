#!/usr/bin/env bash
# test-brief-card.sh - guard for skills/poteto/references/brief.md (distilled-briefs R1, R2, R8).
# No arguments: the shipped card must pass and every negative fixture under
# scripts/ci/fixtures/brief-card/ must fail. With arguments: check exactly those files.
# Read-only: writes nothing, so the checkout stays clean.
set -euo pipefail
cd "$(dirname "$0")/../.."

check() { # <card>: exit 0 when the card holds every rule, else name each gap
	python3 -I - "$1" <<'PY'
import re, sys
path = sys.argv[1]
try:
    text = open(path, encoding="utf-8").read()
except OSError as e:
    print(f"{path}: cannot read: {e}"); sys.exit(1)
lines = text.splitlines()
gaps = []
if len(lines) >= 60:
    gaps.append(f"{len(lines)} lines; the card stays under 60")
def table(first):
    """Rows (lists of cells) of the table whose header's first cell is first."""
    rows, on = [], False
    for line in lines:
        if not line.startswith("|"):
            if on:
                break
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if not on:
            if cells[0].lower() == first:
                on = True
            continue
        if set(cells[0]) <= set("-: "):
            continue
        rows.append(cells)
    return rows
elements = ["goal", "done check", "proof", "known context", "real constraints"]
rows = {r[0].lower().strip("*"): r for r in table("element")}
diag = {r[0].lower().strip("*"): r for r in table("missing")}
for e in elements:
    r = rows.get(e)
    if not r or len(r) < 3 or not r[-1].lower().startswith("test:") or len(r[-1]) < 12:
        gaps.append(f"element '{e}': no row with a one-line 'Test:' in the element table")
    d = diag.get(e)
    if not d or len(d) < 2 or not d[-1].rstrip("`").endswith("?"):
        gaps.append(f"element '{e}': no question in the '| missing' diagnosis table")
low = text.lower()
for s in ["the how", "the step list", "the theory of the cause"]:
    if not re.search(r"^- \*\*" + re.escape(s) + r"\*\*", low, re.M):
        gaps.append(f"strip rule '{s}' missing (a '- **{s}**' bullet)")
if not re.search(r"^exception\b.*\btrm\b.*high-risk", low, re.M):
    gaps.append("the one exception for the how (a low-TRM, high-risk step) missing")
if re.search(r"^\s*\d+\.\s", text, re.M):
    gaps.append("numbered steps: the card describes elements, not a second procedure")
for g in gaps:
    print(f"{path}: {g}")
sys.exit(1 if gaps else 0)
PY
}

if [ "$#" -gt 0 ]; then
	rc=0
	for f in "$@"; do check "$f" || rc=1; done
	exit "$rc"
fi

fail=0
if check skills/poteto/references/brief.md; then
	echo "  ok  - skills/poteto/references/brief.md holds every rule"
else
	echo "  FAIL - skills/poteto/references/brief.md"; fail=1
fi
found=0
for f in scripts/ci/fixtures/brief-card/*.md; do
	[ -e "$f" ] || continue
	found=1
	if out=$(check "$f"); then
		echo "  FAIL - negative fixture accepted: $f"; fail=1
	else
		echo "  ok  - negative fixture rejected: $f"
		printf '%s\n' "$out" | sed 's/^/        /'
	fi
done
if [ "$found" -eq 0 ]; then echo "  FAIL - no negative fixture under scripts/ci/fixtures/brief-card/"; fail=1; fi
exit "$fail"
