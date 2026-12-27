#!/usr/bin/env python3
"""Print an upstream intake proposal: python3 -I scripts/ci/upstream-intake.py --dry-run

Reads the pin and the per-file rows in skills/poteto-mode/NOTICE.md and the ledger in
.monows/research/poteto-distilled/upstream-cursor.md, then prints, for each tracked
adapted file, the upstream commit its row cites, whether that is behind the pin,
and the verdict it would need. It reads no network, writes nothing, never edits
NOTICE.md and is never run from CI. --apply is refused: see APPLY_REFUSAL.
"""
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
NOTICE = ROOT / "skills/poteto-mode/NOTICE.md"
LEDGER = ROOT / ".monows/research/poteto-distilled/upstream-cursor.md"
APPLY_REFUSAL = (
    "upstream-intake.py: --apply is refused. A port is a planned change: an agent applies it "
    "under a plan in .monows/plans/, adds the NOTICE.md and ledger rows in the same commit, and it "
    "is reviewed like any other diff. Undo a bad port with git revert of that commit alone."
)
PATHLIKE = re.compile(r"^(skills/|\.claude/|playbooks/|references/)\S*$|^[a-z0-9-]+\.md$")
VERSION = re.compile(r"\bv?(\d+\.\d+\.\d+)\b")
SHA = re.compile(r"`([0-9a-f]{7,40})`")


def tracked():
    out = subprocess.run(["git", "-C", str(ROOT), "ls-files"], capture_output=True, text=True, check=True)
    return out.stdout.splitlines()


def resolve(token, files):
    t = token.rstrip("/")
    if t in files:
        return [t]
    hits = [f for f in files if f.endswith("/" + t)]
    if hits:
        return hits
    if any(f.startswith(t + "/") or ("/" + t + "/") in f for f in files):
        return [t + "/"]
    return []


def ours(sha):
    """A sha that is a commit of this repository (a NOTICE row citing our own history)."""
    probe = subprocess.run(["git", "-C", str(ROOT), "cat-file", "-e", sha + "^{commit}"], capture_output=True)
    return probe.returncode == 0


def upstream_shas(text):
    """Short upstream shas in text, in order, without our own commits."""
    return [s[:7] for s in dict.fromkeys(SHA.findall(text)) if not ours(s)]


def ledger_shas():
    if not LEDGER.is_file():
        return {}
    shas = {}
    for line in LEDGER.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        m = SHA.fullmatch(cells[1]) if line.startswith("|") and len(cells) > 4 else None
        if m:
            shas[m.group(1)[:7]] = cells[4]
    return shas


def dry_run():
    text = NOTICE.read_text(encoding="utf-8")
    pin = re.search(r"pinned at ([0-9.]+) \(`([0-9a-f]{7,40})`\)", text)
    if not pin:
        print("upstream-intake.py: no pin line ('pinned at <version> (`<sha>`)') in NOTICE.md", file=sys.stderr)
        return 1
    version, pin_sha = pin.groups()
    prose = text.split("\n## ", 1)[0]
    files = tracked()
    ledger = ledger_shas()
    print(f"Upstream intake proposal (dry run: nothing written, no network read)")
    print(f"pin: cursor/plugins pstack/ {version} ({pin_sha}), from skills/poteto-mode/NOTICE.md")
    print(f"ledger: {len(ledger)} rows in {LEDGER.relative_to(ROOT)}; grep it for a sha before reading upstream")
    print()
    seen = set()
    behind = 0
    for row in prose.splitlines():
        if not any(PATHLIKE.match(t) for t in re.findall(r"`([^`]+)`", row)):
            continue
        row_shas = upstream_shas(row)
        row_versions = VERSION.findall(row)
        for clause in re.split(r"; |\. ", row):
            tokens = [m for m in re.finditer(r"`([^`]+)`", clause) if PATHLIKE.match(m.group(1))]
            for i, m in enumerate(tokens):
                # a path takes the shas between it and the next path in its clause, else the clause's
                end = tokens[i + 1].start() if i + 1 < len(tokens) else len(clause)
                shas = upstream_shas(clause[m.end():end]) or upstream_shas(clause)
                versions = VERSION.findall(clause)
                unrecorded = "not recorded" in clause and not shas
                if not shas and not unrecorded:
                    shas, versions = row_shas, versions or row_versions
                for path in resolve(m.group(1), files):
                    if path in seen:
                        continue
                    seen.add(path)
                    cited = "not recorded" if unrecorded else ", ".join(shas)
                    if "pstack-claude" in row:
                        status = "other upstream (michael-denyer/pstack-claude); outside the pstack pin"
                        need = "a ledger verdict per upstream commit after the cited one, if that repo is read again"
                    elif pin_sha[:7] in shas or version in versions:
                        status = f"at pin {version} ({pin_sha[:7]})"
                        need = "none until upstream moves past the pin"
                    elif unrecorded:
                        behind += 1
                        status = "source commit not recorded"
                        need = "name the source commit, then adopt | adapt | reject in the ledger for each change after it"
                    else:
                        behind += 1
                        status = f"behind pin: cites {cited}"
                        need = "adopt | adapt | reject in the ledger for each upstream change to its source after the cited commit"
                    unread = [s for s in shas if s not in ledger]
                    print(f"- {path}")
                    print(f"    cites: {cited}{'' if not unread else '  (no ledger row: ' + ', '.join(unread) + ')'}")
                    print(f"    status: {status}")
                    print(f"    verdict needed: {need}")
    print()
    print(f"{len(seen)} adapted paths, {behind} behind the pin. A port is a planned change: no file was changed.")
    return 0


def main(argv):
    if argv == ["--dry-run"]:
        return dry_run()
    if "--apply" in argv:
        print(APPLY_REFUSAL, file=sys.stderr)
        return 3
    print(__doc__.strip().splitlines()[0], file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
