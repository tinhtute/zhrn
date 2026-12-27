#!/usr/bin/env python3
"""Report how long this project's past agents ran, per role.

Usage: agent-time.py [--days N]

Reads the agent logs (<session>/subagents/agent-*.jsonl) of this repository and
its worktrees under ~/.claude/projects/, and nothing else; sends nothing. Prints
one line per role, never a task's text:

  <role>: p50 <min> min, p90 <min> min, <tokens> output tokens p50, <n> runs
  <role>: too few runs (<n>)                    (under 5 runs)

Time is active time: the gaps between an agent's records, each counted as at
most 15 minutes. A log that names another folder as its working directory, or that
cannot be read, does not count. --days N counts only runs that started in the last N days.
"""
import argparse
import collections
import datetime
import glob
import json
import os
import re
import subprocess

PROJECTS = os.path.expanduser("~/.claude/projects")
MIN_RUNS = 5
MAX_GAP = 900  # seconds; a longer silence is a wait, not work


def folders():
    """The working directory and every worktree of its repository, as log folder -> paths."""
    git = subprocess.run(["git", "worktree", "list", "--porcelain"], capture_output=True, text=True)
    roots = [line[len("worktree "):] for line in git.stdout.splitlines() if line.startswith("worktree ")]
    found = collections.defaultdict(set)
    for p in [os.getcwd(), *roots]:
        found[os.path.join(PROJECTS, re.sub(r"[^A-Za-z0-9]", "-", p))].add(p)
    return found


def stamp(value):
    try:
        t = datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t.timestamp() if t.tzinfo else None


def role_of(log):
    try:
        with open(log[: -len(".jsonl")] + ".meta.json", encoding="utf-8") as f:
            role = json.load(f).get("agentType")
    except (OSError, ValueError, AttributeError):
        role = None
    return role if isinstance(role, str) and re.fullmatch(r"[\w:.-]{1,60}", role) else "unknown"


def measure(log, roots):
    """(start, active seconds, output tokens) of one agent, or None for a log with no time in it or of another folder."""
    times, tokens, cwd = [], {}, None
    with open(log, encoding="utf-8", errors="replace") as f:
        for line in f:
            try:
                rec = json.loads(line)
            except (ValueError, RecursionError):
                continue
            if not isinstance(rec, dict):
                continue
            # Folder names are lossy: my-app and my.app share one, so the first cwd decides.
            if cwd is None and isinstance(rec.get("cwd"), str):
                cwd = rec["cwd"]
                if not any(cwd == r or cwd.startswith(r + os.sep) for r in roots):
                    return None
            t = stamp(rec.get("timestamp"))
            if t is not None:
                times.append(t)
            msg = rec.get("message")
            if rec.get("type") == "assistant" and isinstance(msg, dict) and isinstance(msg.get("usage"), dict):
                # One message spans several records and repeats its usage: keep the largest per id.
                n = msg["usage"].get("output_tokens")
                key = str(msg.get("id"))
                tokens[key] = max(tokens.get(key, 0), n if isinstance(n, int) else 0)
    if len(times) < 2:
        return None
    times.sort()
    return times[0], sum(min(b - a, MAX_GAP) for a, b in zip(times, times[1:])), sum(tokens.values())


def percentile(values, p):
    """Nearest rank."""
    ordered = sorted(values)
    return ordered[max(0, -(-len(ordered) * p // 100) - 1)]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--days", type=float, help="count only runs that started in the last N days")
    args = ap.parse_args()
    since = 0 if args.days is None else datetime.datetime.now().timestamp() - args.days * 86400
    runs = collections.defaultdict(list)
    for folder, roots in folders().items():
        for log in glob.glob(os.path.join(glob.escape(folder), "*", "subagents", "agent-*.jsonl")):
            try:
                run = measure(log, roots)
            except OSError:
                continue
            if run and run[0] >= since:
                runs[role_of(log)].append(run)
    if not runs:
        print("no agent runs recorded for this project")
    for role, seen in sorted(runs.items()):
        if len(seen) < MIN_RUNS:
            print(f"{role}: too few runs ({len(seen)})")
            continue
        secs, toks = [r[1] for r in seen], [r[2] for r in seen]
        print(f"{role}: p50 {percentile(secs, 50) / 60:.1f} min, p90 {percentile(secs, 90) / 60:.1f} min, "
              f"{percentile(toks, 50)} output tokens p50, {len(seen)} runs")


if __name__ == "__main__":
    main()
