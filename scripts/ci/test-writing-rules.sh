#!/usr/bin/env bash
# test-writing-rules.sh - guard for the written-evidence shapes in
# skills/tools/technical-writing/references/technical-writing.md (distilled-briefs R5, R6, R8).
# No arguments: the rules file must define the three shapes and the refusals,
# every good-*.md fixture under scripts/ci/fixtures/writing-rules/ must pass the
# pointer-per-claim check and every bad-*.md fixture must fail it.
# With arguments: run the pointer-per-claim check on exactly those files.
# Read-only: writes nothing, so the checkout stays clean.
set -euo pipefail
cd "$(dirname "$0")/../.."
rules=skills/tools/technical-writing/references/technical-writing.md
fx=scripts/ci/fixtures/writing-rules

check_rules() { # <rules file>: the three shapes, each with its pointer rule, and the refusals
	python3 -I - "$1" <<'PY'
import re, sys
path = sys.argv[1]
try:
    text = open(path, encoding="utf-8").read()
except OSError as e:
    print(f"{path}: cannot read: {e}"); sys.exit(1)
gaps = []
sections = {}
cur = None
for line in text.splitlines():
    m = re.match(r"^## (.+)$", line)
    if m:
        cur = m.group(1).strip().lower(); sections[cur] = []
    elif cur:
        sections[cur].append(line)
for shape in ["pr body", "release note", "handoff"]:
    body = "\n".join(sections.get(shape, [])).lower()
    if not body:
        gaps.append(f"no '## {shape}' shape")
    elif "pointer" not in body:
        gaps.append(f"shape '{shape}' states no pointer rule")
low = re.sub(r"\s+", " ", text.lower())
for phrase, why in [("a path", "pointer kind: a path"), ("a command with its output", "pointer kind: a command with its output"),
                    ("a url", "pointer kind: a URL"), ("unsupported number", "refusal: an unsupported number"),
                    ("first-person", "refusal: a first-person experience claim"), ("named person", "refusal: a named person without a link")]:
    if phrase not in low:
        gaps.append(f"missing {why} ('{phrase}')")
for g in gaps:
    print(f"{path}: {g}")
sys.exit(1 if gaps else 0)
PY
}

check_body() { # <body>: every claim line carries a pointer
	python3 -I - "$1" <<'PY'
import re, sys
path = sys.argv[1]
try:
    lines = open(path, encoding="utf-8").read().splitlines()
except OSError as e:
    print(f"{path}: cannot read: {e}"); sys.exit(1)
url = re.compile(r"https?://\S+")
span = re.compile(r"`([^`]+)`")
def is_path(s):
    return "/" in s or re.search(r"\.[A-Za-z][\w-]*(:\d+(-\d+)?)?$", s) is not None
ran = re.compile(r"`[^`]+`[^`]*?\b(exit|rc=)\s*\d+", re.I)
bad, fence = [], False
for n, line in enumerate(lines, 1):
    s = line.strip()
    if s.startswith("```"):
        fence = not fence; continue
    if fence or not s or s.startswith("#") or re.fullmatch(r"[|:\- ]+", s):
        continue
    if url.search(s) or ran.search(s) or any(is_path(x) for x in span.findall(s)):
        continue
    bad.append(f"{path}:{n}: claim without a pointer (a path, a command with its output, or a URL): {s}")
for b in bad:
    print(b)
sys.exit(1 if bad else 0)
PY
}

if [ "$#" -gt 0 ]; then
	rc=0
	for f in "$@"; do check_body "$f" || rc=1; done
	exit "$rc"
fi

fail=0
if check_rules "$rules"; then echo "  ok  - $rules defines the three shapes and the refusals"; else echo "  FAIL - $rules"; fail=1; fi
good=0 badn=0
for f in "$fx"/good-*.md; do
	[ -e "$f" ] || continue
	good=$((good + 1))
	if out=$(check_body "$f"); then echo "  ok  - good fixture passes: $f"; else echo "  FAIL - good fixture rejected: $f"; printf '%s\n' "$out" | sed 's/^/        /'; fail=1; fi
done
for f in "$fx"/bad-*.md; do
	[ -e "$f" ] || continue
	badn=$((badn + 1))
	if out=$(check_body "$f"); then echo "  FAIL - bad fixture accepted: $f"; fail=1; else echo "  ok  - bad fixture rejected: $f"; printf '%s\n' "$out" | sed 's/^/        /'; fi
done
if [ "$good" -eq 0 ] || [ "$badn" -eq 0 ]; then echo "  FAIL - need at least one good-*.md and one bad-*.md under $fx"; fail=1; fi
exit "$fail"
