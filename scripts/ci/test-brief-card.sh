#!/usr/bin/env bash
# test-brief-card.sh - guard for skills/poteto-mode/references/brief.md (distilled-briefs R1, R2, R8).
#
# No arguments:
#   - the shipped card holds every rule: under 60 lines; a row per element with a
#     one-line "Test:" question; a "| missing" diagnosis row per element ending
#     in a question; the three "- **<strip rule>**" bullets; the exception line
#     starting "Exception: keep the how for a low-TRM, high-risk step"; no
#     numbered steps and no bullet beyond the three strip rules;
#   - scripts/ci/fixtures/brief-card/missing-done-check.md equals the card minus
#     its two done-check rows (so it cannot drift) and is rejected;
#   - in-memory mutations: an inverted exception, a garbage Test cell and a
#     bulleted procedure are rejected; indented tables are accepted.
# With arguments: check exactly those files as cards.
#
# Limits: it checks shape and wording anchors, not whether a test or question is
# a good one; a procedure written as prose paragraphs passes.
# Read-only: writes nothing, so the checkout stays clean.
set -euo pipefail
cd "$(dirname "$0")/../.."

run() {
	python3 -I - "$@" <<'PY'
import re, sys

ELEMENTS = ["goal", "done check", "proof", "known context", "real constraints"]
STRIPS = ["the how", "the step list", "the theory of the cause"]

def check(text):
    lines = text.splitlines()
    gaps = []
    if len(lines) >= 60:
        gaps.append(f"{len(lines)} lines; the card stays under 60")
    def table(first):
        rows, on = [], False
        for line in lines:
            s = line.strip()
            if not s.startswith("|"):
                if on:
                    break
                continue
            cells = [c.strip() for c in s.strip("|").split("|")]
            if not on:
                on = cells[0].lower() == first
                continue
            if set(cells[0]) <= set("-: "):
                continue
            rows.append(cells)
        return rows
    rows = {r[0].lower().strip("*"): r for r in table("element")}
    diag = {r[0].lower().strip("*"): r for r in table("missing")}
    for e in ELEMENTS:
        r = rows.get(e)
        t = r[-1] if r and len(r) >= 3 else ""
        if not (t.lower().startswith("test:") and "?" in t and len(t[5:].split()) >= 5):
            gaps.append(f"element '{e}': no one-line 'Test:' question (5+ words) in the element table")
        d = diag.get(e)
        if not d or len(d) < 2 or not d[-1].rstrip("` ").endswith("?") or len(d[-1].split()) < 4:
            gaps.append(f"element '{e}': no question in the '| missing' diagnosis table")
    low = text.lower()
    for s in STRIPS:
        if not re.search(r"^- \*\*" + re.escape(s) + r"\*\*", low, re.M):
            gaps.append(f"strip rule '{s}' missing (a '- **{s}**' bullet)")
    if not re.search(r"^exception: keep the how for a low-trm, high-risk step\b", low, re.M):
        gaps.append("the one exception missing or inverted (want 'Exception: keep the how for a low-TRM, high-risk step')")
    if re.search(r"^\s*\d+[.)]\s", text, re.M):
        gaps.append("numbered steps: the card describes elements, not a second procedure")
    strip_bullet = re.compile(r"^- \*\*(" + "|".join(map(re.escape, STRIPS)) + r")\*\*")
    extra = [l for l in lines if re.match(r"^\s*[-*+]\s", l) and not strip_bullet.match(l.lower())]
    if extra:
        gaps.append(f"bullets beyond the three strip rules (a second procedure): {extra[0].strip()}")
    return gaps

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

if sys.argv[1] == "card":
    rc = 0
    for p in sys.argv[2:]:
        try:
            g = check(read(p))
        except OSError as e:
            g = [f"cannot read: {e}"]
        for x in g:
            print(f"{p}: {x}"); rc = 1
    sys.exit(rc)

card_path, fx = sys.argv[2], sys.argv[3]
fail = 0
def ok(m): print(f"  ok  - {m}")
def no(m):
    global fail; fail = 1; print(f"  FAIL - {m}")
card = read(card_path)
g = check(card)
(ok if not g else no)(f"{card_path} holds every rule" + "".join(f"\n        {x}" for x in g))
want = "".join(l for l in card.splitlines(True) if not l.startswith("| done check |"))
fixture = f"{fx}/missing-done-check.md"
try:
    got = read(fixture)
except OSError:
    got = None
(ok if got == want else no)(f"{fixture} is the shipped card minus its done-check rows" + ("" if got == want else " (drifted: regenerate it from the card)"))
if got is not None:
    g = check(got)
    (ok if any("'done check'" in x for x in g) else no)(f"negative fixture rejected: {fixture}" + "".join(f"\n        {x}" for x in g))
muts = [
    ("exception inverted", re.sub(r"^Exception: keep the how for", "Exception: never keep the how, not even for", card, flags=re.M), False),
    ("garbage Test cell", card.replace("Test: could someone who was not there re-run or open it?", "Test: asdf qwer zxcv"), False),
    ("bulleted procedure", card + "\n- First read the brief.\n- Then rewrite it.\n", False),
    ("indented tables", re.sub(r"^\|", "  |", card, flags=re.M), True),
]
for name, text, accept in muts:
    g = check(text)
    good = (not g) if accept else bool(g)
    (ok if good else no)(f"mutated card {'accepted' if accept else 'rejected'}: {name}" + (f" ({g[0]})" if g and not accept else ""))
sys.exit(fail)
PY
}

if [ "$#" -gt 0 ]; then
	run card "$@"
else
	run self skills/poteto-mode/references/brief.md scripts/ci/fixtures/brief-card
fi
