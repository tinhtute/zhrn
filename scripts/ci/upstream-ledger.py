#!/usr/bin/env python3
"""Check the upstream ledger: python3 -I scripts/ci/upstream-ledger.py --check LEDGER [--notice NOTICE].

The ledger is the first Markdown table in LEDGER whose header names Sha, Date read,
Verdict and Reason. Each row needs a backticked hex sha (7-40 chars) that no other
row shares (a shorter sha that prefixes a longer one is the same commit), a valid
YYYY-MM-DD date, a verdict of adopt, adapt or reject, a reason, and a sha that the
NOTICE (default skills/poteto/NOTICE.md) cites. Exit 0 clean, 1 on a bad row, 2 on usage.
"""
import datetime
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
VERDICTS = {"adopt", "adapt", "reject"}
NEEDED = ("sha", "date read", "verdict", "reason")


def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


def rows(text):
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if not line.lstrip().startswith("|"):
            continue
        head = [c.lower() for c in cells(line)]
        if all(n in head for n in NEEDED):
            col = {n: head.index(n) for n in head}
            for j, row in enumerate(lines[i + 2:], start=i + 3):
                if not row.lstrip().startswith("|"):
                    return
                c = cells(row)
                c += [""] * (len(head) - len(c))
                yield j, {n: c[k] for n, k in col.items()}
            return


def check(ledger, notice):
    problems = []
    notice_text = notice.read_text(encoding="utf-8")
    seen = []
    count = 0
    for line, row in rows(ledger.read_text(encoding="utf-8")):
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
    if count == 0:
        problems.append(f"{ledger}: no ledger table with Sha, Date read, Verdict and Reason columns")
    return count, problems


def main(argv):
    if len(argv) not in (2, 4) or argv[0] != "--check" or (len(argv) == 4 and argv[2] != "--notice"):
        print(__doc__.strip().splitlines()[0], file=sys.stderr)
        return 2
    ledger = pathlib.Path(argv[1])
    notice = pathlib.Path(argv[3]) if len(argv) == 4 else ROOT / "skills/poteto/NOTICE.md"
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
