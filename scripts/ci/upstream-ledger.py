#!/usr/bin/env python3
"""Check the upstream ledger: python3 -I scripts/ci/upstream-ledger.py --check LEDGER [--notice NOTICE] | --selftest

The ledger is the Markdown table in LEDGER whose header names Sha, Date read,
Verdict and Reason; the header must be followed by a |---| separator line. Every
table line after the header is a ledger row, blank lines between rows included. Each row needs a backticked hex sha (7-40 chars) that no other
row shares (a shorter sha that prefixes a longer one is the same commit), a valid
YYYY-MM-DD date, a verdict of adopt, adapt or reject, a reason, and a sha that the
NOTICE (default skills/poteto-mode/NOTICE.md) cites. Exit 0 clean, 1 on a bad row, 2 on usage.

--selftest proves every fixture in scripts/ci/fixtures/upstream-ledger/ fails for its
own reason, checks the real ledger, and runs scripts/ci/upstream-intake.py: --dry-run
must exit 0 and leave git status unchanged, --apply must exit non-zero.
"""
import datetime
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
VERDICTS = {"adopt", "adapt", "reject"}
NEEDED = ("sha", "date read", "verdict", "reason")
LEDGER = ROOT / ".monows/research/poteto-distilled/upstream-cursor.md"
FIXTURES = ROOT / "scripts/ci/fixtures/upstream-ledger"
# fixture name -> a phrase its refusal must contain
EXPECT = {
    "bad-date": "date '2026-13-07' is not YYYY-MM-DD",
    "duplicate-sha": "duplicate sha",
    "no-notice-row": "has no counterpart",
    "no-separator": "no |---| separator",
    "no-verdict": "verdict '' is not adopt",
    "rows-after-blank": "verdict 'maybe' is not adopt",
}


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def is_separator(line):
    return re.fullmatch(r"\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*", line.strip()) is not None


def rows(text, problems, where):
    """Yield (line number, row) for every table line after the ledger header."""
    lines = text.splitlines()
    head = None
    for i, line in enumerate(lines):
        if not line.lstrip().startswith("|"):
            continue
        names = [c.lower() for c in cells(line)]
        if all(n in names for n in NEEDED):
            if head is None:
                head = names
            if i + 1 >= len(lines) or not is_separator(lines[i + 1]):
                problems.append(f"{where}:{i + 1}: ledger header has no |---| separator line after it")
            continue
        if head is None or is_separator(line):
            continue
        c = cells(line)
        c += [""] * (len(head) - len(c))
        yield i + 1, {n: c[k] for k, n in enumerate(head)}


def check(ledger, notice):
    problems = []
    notice_text = notice.read_text(encoding="utf-8")
    seen = []
    count = 0
    for line, row in rows(ledger.read_text(encoding="utf-8"), problems, ledger):
        count += 1
        where = f"{ledger}:{line}"
        m = re.fullmatch(r"`([0-9a-f]{7,40})`", row["sha"])
        if not m:
            problems.append(f"{where}: sha {row['sha']!r} is not a backticked hex sha")
            continue
        sha = m.group(1)
        for other, other_line in seen:
            if sha.startswith(other) or other.startswith(sha):
                problems.append(f"{where}: duplicate sha {sha}, first at line {other_line}")
        seen.append((sha, line))
        try:
            datetime.date.fromisoformat(row["date read"])
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["date read"]):
                raise ValueError
        except ValueError:
            problems.append(f"{where}: date {row['date read']!r} is not YYYY-MM-DD")
        if row["verdict"] not in VERDICTS:
            problems.append(f"{where}: verdict {row['verdict']!r} is not adopt, adapt or reject")
        if not row["reason"]:
            problems.append(f"{where}: no reason")
        if sha[:7] not in notice_text:
            problems.append(f"{where}: {sha[:7]} has no counterpart in {notice}")
    if count == 0 and not problems:
        problems.append(f"{ledger}: no ledger table with Sha, Date read, Verdict and Reason columns")
    return count, problems


def git_status():
    return subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def selftest():
    bad = []
    notice = ROOT / "skills/poteto-mode/NOTICE.md"
    found = sorted(p.stem for p in FIXTURES.glob("*.md"))
    if found != sorted(EXPECT):
        bad.append(f"fixtures {found} differ from the expected set {sorted(EXPECT)}")
    for name, phrase in sorted(EXPECT.items()):
        path = FIXTURES / f"{name}.md"
        if not path.is_file():
            continue
        _, problems = check(path, notice)
        if not any(phrase in p for p in problems):
            bad.append(f"fixture {name} must fail with {phrase!r}, got {problems}")
    count, problems = check(LEDGER, notice)
    bad += [f"real ledger: {p}" for p in problems]
    intake = [sys.executable, "-I", str(ROOT / "scripts/ci/upstream-intake.py")]
    before = git_status()
    dry = subprocess.run(intake + ["--dry-run"], cwd=ROOT, capture_output=True, text=True)
    if dry.returncode != 0:
        bad.append(f"upstream-intake.py --dry-run exited {dry.returncode}: {dry.stderr.strip()}")
    if git_status() != before:
        bad.append("upstream-intake.py --dry-run changed the work tree")
    apply = subprocess.run(intake + ["--apply"], cwd=ROOT, capture_output=True, text=True)
    if apply.returncode == 0:
        bad.append("upstream-intake.py --apply exited 0 but must be refused")
    if git_status() != before:
        bad.append("upstream-intake.py --apply changed the work tree")
    for b in bad:
        print(f"❌ {b}")
    if bad:
        return 1
    print(f"✅ {len(EXPECT)} ledger fixtures refused for their reason; {LEDGER.relative_to(ROOT)}: {count} rows;"
          f" upstream-intake.py --dry-run rc=0 with the tree unchanged, --apply rc={apply.returncode}")
    return 0


def main(argv):
    if argv == ["--selftest"]:
        return selftest()
    if len(argv) not in (2, 4) or argv[0] != "--check" or (len(argv) == 4 and argv[2] != "--notice"):
        print(__doc__.strip().splitlines()[0], file=sys.stderr)
        return 2
    ledger = pathlib.Path(argv[1])
    notice = pathlib.Path(argv[3]) if len(argv) == 4 else ROOT / "skills/poteto-mode/NOTICE.md"
    for p in (ledger, notice):
        if not p.is_file():
            print(f"no such file: {p}", file=sys.stderr)
            return 2
    count, problems = check(ledger, notice)
    for p in problems:
        print(f"❌ {p}")
    if problems:
        return 1
    print(f"✅ {ledger}: {count} rows, no duplicate sha, every row has a verdict")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
