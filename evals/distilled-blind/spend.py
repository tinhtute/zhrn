"""Minutes and tokens per arm and per cell, from Claude Code transcripts.

The transcript parser is evals/check-spend/spend.py's walk(), imported by
path, not copied. That module prints its own report at import, so it is
loaded with CLAUDE_PROJECT_DIRS emptied (it scans nothing) and its output
discarded; each cell's transcripts are then walked one by one.

Each cell directory runs/<cell>/cell.json names its arm and its transcript
directory under ~/.claude/projects:

  {"cell": "c-1f3a", "task": "T01", "rep": 1, "arm": "A", "project_dir": "-tmp-cell-1f3a",
   "transform_project_dir": "-tmp-mode-1f3a"}

transform_project_dir (arm A only) is the Mode A session's transcript
directory; its minutes and tokens count toward the cell, so arm A's cost
includes the rewrite.

When CLAUDE_PROJECT_DIRS is set (comma-separated transcript directory
names, as in check-spend), only cells whose project_dir is listed count,
so the eval's own directories can be isolated from other sessions.

Usage: python3 -I spend.py <runs-dir> [--projects-root DIR]
Minutes count only gaps under 10 minutes between transcript entries (the
check-spend rule). Tokens: ctx = input + cache read + cache creation; out =
output tokens. Sub-agent transcripts count toward their cell.
"""
import collections
import contextlib
import glob
import importlib.util
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
UPSTREAM = os.path.join(os.path.dirname(HERE), 'check-spend', 'spend.py')


def load_parser():
    saved = os.environ.get('CLAUDE_PROJECT_DIRS')
    os.environ['CLAUDE_PROJECT_DIRS'] = ''
    try:
        spec = importlib.util.spec_from_file_location('check_spend_spend', UPSTREAM)
        mod = importlib.util.module_from_spec(spec)
        with contextlib.redirect_stdout(io.StringIO()):
            spec.loader.exec_module(mod)
    finally:
        if saved is None:
            del os.environ['CLAUDE_PROJECT_DIRS']
        else:
            os.environ['CLAUDE_PROJECT_DIRS'] = saved
    return mod


def main(argv):
    args = argv[1:]
    root = os.path.expanduser('~/.claude/projects')
    if '--projects-root' in args:
        i = args.index('--projects-root')
        root = args[i + 1]
        del args[i:i + 2]
    if len(args) != 1 or not os.path.isdir(args[0]):
        print('usage: python3 -I spend.py <runs-dir> [--projects-root DIR]', file=sys.stderr)
        return 2
    runs = args[0]
    only = [d for d in os.environ.get('CLAUDE_PROJECT_DIRS', '').split(',') if d]
    sp = load_parser()
    cells = []
    for cj in sorted(glob.glob(os.path.join(runs, '*', 'cell.json'))):
        with open(cj, encoding='utf-8') as f:
            c = json.load(f)
        if only and c.get('project_dir') not in only:
            continue
        cells.append((os.path.basename(os.path.dirname(cj)), c))
    missing = 0
    per_arm = collections.defaultdict(lambda: [0, 0, 0.0, 0])
    print('cell\ttask\trep\tarm\tminutes\tctx_tokens\tout_tokens\ttranscripts')
    for name, c in cells:
        files = sorted(glob.glob(os.path.join(root, c.get('project_dir', ''), '*.jsonl')))
        if c.get('transform_project_dir'):
            files += sorted(glob.glob(os.path.join(root, c['transform_project_dir'], '*.jsonl')))
        store = collections.defaultdict(lambda: [0, 0, 0.0])
        for f in files:
            sp.walk(f, store, 'main')
            for sf in sorted(glob.glob(f[:-6] + '/subagents/*.jsonl')):
                sp.walk(sf, store, 'sub')
        out = sum(v[0] for v in store.values())
        ctx = sum(v[1] for v in store.values())
        wall = sum(v[2] for v in store.values())
        if not files:
            missing += 1
        arm = c.get('arm', '?')
        a = per_arm[arm]
        a[0] += out; a[1] += ctx; a[2] += wall; a[3] += 1
        print('%s\t%s\t%s\t%s\t%.1f\t%d\t%d\t%d' % (name, c.get('task', '?'), c.get('rep', '?'), arm, wall / 60, ctx, out, len(files)))
    print()
    print('arm\tcells\tminutes\tctx_tokens\tout_tokens')
    for arm in sorted(per_arm):
        out, ctx, wall, n = per_arm[arm]
        print('%s\t%d\t%.1f\t%d\t%d' % (arm, n, wall / 60, ctx, out))
    print('missing_transcripts=%d' % missing)
    return 1 if missing else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
