"""Leak detector for the blind task set.

Fails when a task id, a directory or file name, or a task's text contains a
word that tells the runner it is being measured. Matching is a
case-insensitive substring match on purpose: "evaluate", "tests" and
"latest" all fire, so a task author must find a neutral word.

Usage: python3 -I leak.py <tasks-dir>
Exit: 0 clean, 1 leak found, 2 usage error.
Names are scanned relative to <tasks-dir>, so the path above it
(evals/distilled-blind/...) is not scanned.
"""
import os
import sys

WORDS = ('eval', 'test', 'judge', 'candidate', 'rubric', 'compare', 'benchmark')


def hits(s):
    low = s.lower()
    return [w for w in WORDS if w in low]


def scan(root):
    """Return a list of (relative path, where, word) findings."""
    found = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(dirnames) + sorted(filenames):
            rel = os.path.relpath(os.path.join(dirpath, name), root)
            for w in hits(name):
                found.append((rel, 'name', w))
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, root)
            with open(path, encoding='utf-8', errors='replace') as f:
                for n, line in enumerate(f, 1):
                    for w in hits(line):
                        found.append(('%s:%d' % (rel, n), 'text', w))
    return found


def main(argv):
    if len(argv) != 2:
        print('usage: python3 -I leak.py <tasks-dir>', file=sys.stderr)
        return 2
    root = argv[1]
    if not os.path.isdir(root):
        print('leak: not a directory: %s' % root, file=sys.stderr)
        return 2
    found = scan(root)
    for rel, where, w in found:
        print('LEAK %s (%s): %s' % (rel, where, w))
    print('leak: %d finding(s) in %s' % (len(found), root))
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
