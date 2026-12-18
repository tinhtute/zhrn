#!/usr/bin/env bash
# test-writing-rules.sh - guard for the written-evidence shapes in
# skills/tools/technical-writing/references/technical-writing.md (distilled-briefs R5, R6, R8).
#
# No arguments:
#   - the rules file defines the three shapes, the three pointer kinds and E1-E5,
#     each rule line keeping its prohibition wording and no permissive word;
#   - mutated copies of that file, built in memory (one rule deleted per E<n>,
#     E1, E2 and E4 reworded to permit), are each rejected;
#   - every good-*.md under scripts/ci/fixtures/writing-rules/ passes the body check;
#   - every bad-e<n>-*.md fails it on rule E<n> (the digit in its name).
# With arguments: run the body check on exactly those files.
#
# The body check is a line heuristic, not a reader:
#   E1  a claim line (not a heading, a bold label, a check-template field line
#       such as "- Tests:" or "- Try it:", a "**Verdict:**"/"**Revert:**" line,
#       or a "none"/"nothing" line; not intent prose under Why, Scope, Blast
#       Radius or Tradeoffs)
#       needs a backticked path, a backticked command followed by its output
#       (an arrow, "exit N" or "rc=N"), or a URL.
#   E2  a digit left after removing URLs, code spans, dates, versions, #numbers,
#       SHAs and identifiers such as R1 needs a command with output or a URL on
#       the same line; a bare path is not enough. Field and verdict lines
#       skip E2 as well as E1.
#   E3  a fixed list of first-person experience phrases fails outright.
#   E4  a capitalised name or @handle followed by a reporting verb (said,
#       confirmed, ...) needs a URL on the line.
# Limits: it cannot tell whether a pointer is true or produced the number, an
# all-lowercase or unusual phrasing slips past E3 and E4, and E5 (voice) is
# checked only as text in the rules file, never in a body.
# Read-only: writes nothing, so the checkout stays clean.
set -euo pipefail
cd "$(dirname "$0")/../.."
rules=skills/tools/technical-writing/references/technical-writing.md
fx=scripts/ci/fixtures/writing-rules

run() {
	python3 -I - "$@" <<'PY'
import re, sys

def sections_of(lines):
    cur, out = "", []
    for line in lines:
        m = re.match(r"^##\s+(.+?)\s*$", line)
        if m:
            cur = m.group(1).lower()
        out.append(cur)
    return out

# ---- rules file -------------------------------------------------------------
RULES = {
    1: r"^one claim per line, and every claim line carries a pointer\b",
    2: r"^no unsupported number:.*\bonly\b",
    3: r"^no first-person experience claim\b",
    4: r"^no claim attributed to a named person without a link\b",
    5: r"^never write in someone else's voice\b",
}
PERMIT = re.compile(r"\b(may|allowed|optional|fine|acceptable|ok to|is ok)\b", re.I)

def check_rules(text):
    gaps, lines = [], text.splitlines()
    secs = {}
    for line, sec in zip(lines, sections_of(lines)):
        if sec and not line.startswith("## "):
            secs.setdefault(sec, []).append(line)
    for shape in ["pr body", "release note", "handoff"]:
        body = "\n".join(secs.get(shape, [])).lower()
        if not body.strip():
            gaps.append(f"no '## {shape}' shape")
        elif "pointer" not in body:
            gaps.append(f"shape '{shape}' states no pointer rule")
    low = re.sub(r"\s+", " ", text.lower())
    for kind in ["a path", "a command with its output", "a url"]:
        if kind not in low:
            gaps.append(f"pointer kind '{kind}' not defined")
    for n, force in RULES.items():
        found = [m.group(1) for m in re.finditer(r"^- \*\*E%d\.\*\*\s+(.+)$" % n, text, re.M)]
        if len(found) != 1:
            gaps.append(f"E{n}: want exactly one '- **E{n}.**' rule line, found {len(found)}")
            continue
        rule = found[0]
        if not re.search(force, rule.lower()):
            gaps.append(f"E{n}: lost its prohibition wording (want /{force}/): {rule}")
        if PERMIT.search(rule):
            gaps.append(f"E{n}: reworded to permit ('{PERMIT.search(rule).group(0)}'): {rule}")
    return gaps

def mutations(text):
    """Mutated copies of the shipped rules that check_rules must reject."""
    out = []
    for n in RULES:
        out.append((f"E{n} deleted", re.sub(r"^- \*\*E%d\.\*\*.*\n" % n, "", text, flags=re.M)))
    out.append(("E2 reworded to permit", re.sub(r"^- \*\*E2\.\*\*.*$", "- **E2.** An unsupported number is fine when it reads well.", text, flags=re.M)))
    out.append(("E4 reworded to permit", re.sub(r"^- \*\*E4\.\*\*.*$", "- **E4.** No claim attributed to a named person without a link is needed; a name alone may stand.", text, flags=re.M)))
    out.append(("E1 reworded to permit", re.sub(r"^- \*\*E1\.\*\*.*$", "- **E1.** One claim per line, and every claim line carries a pointer when convenient; skipping it is optional.", text, flags=re.M)))
    return out

# ---- bodies -----------------------------------------------------------------
INTENT = {"why", "scope", "blast radius", "tradeoffs"}
FIELDS = r"^- (size|always-review paths|tests|exercise|plan|what the checks would miss|try it|not exercised):"
URL = re.compile(r"https?://\S+")
SPAN = re.compile(r"`([^`]+)`")
FIRST = re.compile(r"\b(in my experience|in our experience|from my experience|i(?:'ve| have) (?:seen|found|noticed|watched|used)|we(?:'ve| have) (?:seen|found|noticed)|i (?:saw|noticed|found|know|believe|feel))\b", re.I)
SAYS = re.compile(r"(@[\w-]+|\b[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(said|says|confirmed|confirms|reported|reports|suggested|suggests|noted|notes|approved|agreed|claims|claimed|thinks|believes|wants|told)\b")
NOT_NAMES = {"this", "that", "it", "the", "ci", "check", "test", "tests", "run", "build", "plan", "verifier", "judge", "owner", "guard", "hook", "output"}

def is_path(s):
    return not re.search(r"\s", s) and ("/" in s or re.search(r"\.[A-Za-z][\w-]*(:\d+(-\d+)?)?$", s) is not None)

def has_cmd_output(s):
    for m in SPAN.finditer(s):
        if is_path(m.group(1)):
            continue
        rest = s[m.end():]
        if re.match(r"\s*(→|->|—|:)?\s*(.*?\bexit\s*\d|.*?\brc=\d)", rest) or re.match(r"\s*(→|->|—)\s*\S", rest):
            return True
    return False

def bare_number(s):
    t = URL.sub(" ", s)
    t = SPAN.sub(" ", t)
    t = re.sub(r"\d{4}-\d{2}-\d{2}", " ", t)              # dates
    t = re.sub(r"\b(v\d+(\.\d+)+|\d+\.\d+\.\d+)\b", " ", t)   # versions: v1.2 or 1.2.3, never 40.5
    t = re.sub(r"#\d+", " ", t)                            # PR and issue numbers
    t = re.sub(r"\b(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b", " ", t)  # SHAs
    t = re.sub(r"\b[A-Za-z][\w-]*\d[\w-]*\b", " ", t)      # ids: R1, E2, a-brief2
    return re.search(r"\d", t) is not None

def check_body(path, text):
    bad, fence = [], False
    lines = text.splitlines()
    for n, (line, sec) in enumerate(zip(lines, sections_of(lines)), 1):
        s = line.strip()
        if s.startswith("```"):
            fence = not fence; continue
        if fence or not s or s.startswith("#") or re.fullmatch(r"[|:\- ]+", s):
            continue
        low = s.lower()
        url, cmd = bool(URL.search(s)), has_cmd_output(s)
        ptr = url or cmd or any(is_path(x) for x in SPAN.findall(s))
        label = re.fullmatch(r"\*\*[^*]+\*\*(\s*\([^)]*\))?:?", s) is not None
        field = re.match(r"^\*\*(verdict|revert):\*\*", low) is not None or re.match(FIELDS, low) is not None
        none = re.match(r"^- [^:]{1,40}:\s*\"?(none|nothing)\"?\.?$", low) is not None or low in ("- none", "- nothing")
        exempt = label or field or none
        if FIRST.search(s):
            bad.append(f"{path}:{n}: E3: first-person experience claim; write the artifact instead: {s}")
        m = SAYS.search(s)
        if m and m.group(1).split()[0].lower() not in NOT_NAMES and not url:
            bad.append(f"{path}:{n}: E4: claim attributed to '{m.group(1)}' without a link: {s}")
        if exempt:
            continue
        if bare_number(s) and not (url or cmd):
            bad.append(f"{path}:{n}: E2: a number with no command output or URL that produced it: {s}")
        elif sec not in INTENT and not ptr:
            bad.append(f"{path}:{n}: E1: claim without a pointer (a path, a command with its output, or a URL): {s}")
    return bad

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

mode = sys.argv[1]
if mode == "body":
    rc = 0
    for p in sys.argv[2:]:
        for b in check_body(p, read(p)):
            print(b); rc = 1
    sys.exit(rc)

rules_path, fx = sys.argv[2], sys.argv[3]
import glob, os
fail = 0
def ok(m): print(f"  ok  - {m}")
def no(m):
    global fail; fail = 1; print(f"  FAIL - {m}")
text = read(rules_path)
g = check_rules(text)
(ok if not g else no)(f"{rules_path} defines the three shapes, the pointer kinds and E1-E5" + "".join(f"\n        {x}" for x in g))
for name, mutated in mutations(text):
    g = check_rules(mutated)
    (ok if g else no)(f"mutated rules rejected: {name}" + (f" ({g[0]})" if g else " (accepted)"))
goods = sorted(glob.glob(os.path.join(fx, "good-*.md")))
bads = sorted(glob.glob(os.path.join(fx, "bad-e[0-9]-*.md")))
for p in goods:
    b = check_body(p, read(p))
    (ok if not b else no)(f"good fixture passes: {p}" + "".join(f"\n        {x}" for x in b))
for p in bads:
    want = "E" + re.search(r"bad-e(\d)-", p).group(1)
    b = check_body(p, read(p))
    hit = [x for x in b if f": {want}: " in x]
    (ok if hit else no)(f"bad fixture fails on {want}: {p}" + "".join(f"\n        {x}" for x in (hit or b or ["(accepted)"])))
if not goods or not bads:
    no(f"need good-*.md and bad-e<n>-*.md fixtures under {fx}")
sys.exit(fail)
PY
}

if [ "$#" -gt 0 ]; then
	run body "$@"
else
	run self "$rules" "$fx"
fi
