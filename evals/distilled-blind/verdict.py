"""Parse judge passes and turn them into pair outcomes and one verdict.

One schema, one field. Each line of runs/judged.jsonl is a judge pass:

  {"pair": "p01", "pass": 1, "verdict": "X", "evidence": "a quote from the output"}

verdict is one of X, Y, tie, inconclusive. The judge sees only the labels X
and Y; runs/key.json maps them back to arms per pair and pass:

  {"p01": {"task": "T01", "rep": 1, "1": {"X": "A", "Y": "B"}, "2": {"X": "B", "Y": "A"}}}

Pass 2 must swap the labels of pass 1. A pair outcome is A, B, tie or
inconclusive: both passes must agree after unmapping; a disagreement, a
missing pass or an inconclusive pass makes the pair inconclusive, never a tie.
The overall verdict is promote or inconclusive, by the prereg threshold.

Before it computes anything, --summary runs prereg.py --verify --expect SHA256
(the frozen_sha256 recorded outside this directory, in the plan Log) and
refuses when the freeze fails. It then refuses unless the runs directory holds
exactly the frozen cells (tasks x repetitions x arms, one cell.json each) and
key.json covers exactly the frozen tasks x repetitions, one pair each.

Usage:
  python3 -I verdict.py --selftest
  python3 -I verdict.py --summary <runs-dir> --expect SHA256
Exit: 0 ok, 1 refused (freeze, coverage, schema or key error), 2 usage error.
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PREREG = os.path.join(HERE, 'prereg.json')
PREREG_PY = os.path.join(HERE, 'prereg.py')
JUDGE_VALUES = ('X', 'Y', 'tie', 'inconclusive')
PAIR_VALUES = ('A', 'B', 'tie', 'inconclusive')
VERDICTS = ('promote', 'inconclusive')


class SchemaError(ValueError):
    pass


def parse_row(row):
    """Validate one judge pass; return (pair, pass, verdict)."""
    if not isinstance(row, dict):
        raise SchemaError('row is not an object')
    extra = set(row) - {'pair', 'pass', 'verdict', 'evidence'}
    if extra:
        raise SchemaError('unknown field(s): %s' % ', '.join(sorted(extra)))
    pair, pas, v, ev = row.get('pair'), row.get('pass'), row.get('verdict'), row.get('evidence')
    if not isinstance(pair, str) or not pair:
        raise SchemaError('pair must be a non-empty string')
    if pas not in (1, 2):
        raise SchemaError('pass must be 1 or 2')
    if v not in JUDGE_VALUES:
        raise SchemaError('verdict must be one of %s, got %r' % ('|'.join(JUDGE_VALUES), v))
    if not isinstance(ev, str) or not ev.strip():
        raise SchemaError('evidence must be a non-empty quote (for inconclusive: the reason)')
    return pair, pas, v


def check_key(key):
    for pair, k in key.items():
        m1, m2 = k.get('1'), k.get('2')
        for m in (m1, m2):
            if not isinstance(m, dict) or sorted(m) != ['X', 'Y'] or sorted(m.values()) != ['A', 'B']:
                raise SchemaError('key %s: each pass maps X and Y to A and B' % pair)
        if m1['X'] != m2['Y']:
            raise SchemaError('key %s: pass 2 must swap the labels of pass 1' % pair)


def unmap(v, mapping):
    return mapping[v] if v in ('X', 'Y') else v


def pair_outcome(p1, p2):
    """p1, p2: arm-level values (A, B, tie, inconclusive) or None when missing."""
    if p1 is None or p2 is None:
        return 'inconclusive', False
    if 'inconclusive' in (p1, p2):
        return 'inconclusive', False
    if p1 != p2:
        return 'inconclusive', True  # the passes disagree
    return p1, False


def outcomes(rows, key):
    check_key(key)
    seen = {}
    for row in rows:
        pair, pas, v = parse_row(row)
        if pair not in key:
            raise SchemaError('pair %s is not in key.json' % pair)
        if (pair, pas) in seen:
            raise SchemaError('pair %s pass %d recorded twice' % (pair, pas))
        seen[(pair, pas)] = unmap(v, key[pair][str(pas)])
    res = {}
    disagree = 0
    for pair in sorted(key):
        o, d = pair_outcome(seen.get((pair, 1)), seen.get((pair, 2)))
        res[pair] = o
        disagree += d
    return res, disagree


def overall(res, pairs_total, min_wins):
    wins = sum(1 for o in res.values() if o == 'A')
    return ('promote' if len(res) == pairs_total and wins >= min_wins else 'inconclusive'), wins


def threshold():
    with open(PREREG, encoding='utf-8') as f:
        t = json.load(f)['frozen']['threshold']
    return t['pairs'], t['min_arm_a_wins']


def expected(fr):
    """Frozen design: the set of (task, rep) pairs and of (task, rep, arm) cells."""
    tasks = [t['id'] for t in fr['tasks']]
    reps = range(1, fr['repetitions'] + 1)
    arms = [a['id'] for a in fr['arms']]
    pairs = {(t, r) for t in tasks for r in reps}
    return pairs, {(t, r, a) for (t, r) in pairs for a in arms}


def cell_errors(cells, want):
    """cells: list of (name, (task, rep, arm)); want: the frozen cell set."""
    errs = []
    got = [c for _, c in cells]
    for c in sorted(set(got)):
        if got.count(c) > 1:
            errs.append('cell %s recorded %d times' % (c, got.count(c)))
    for name, c in cells:
        if c not in want:
            errs.append('cell %s is %s, not in the frozen design' % (name, c))
    for c in sorted(want - set(got)):
        errs.append('cell %s is missing' % (c,))
    return errs


def key_errors(key, want_pairs):
    errs = []
    got = []
    for pair, k in sorted(key.items()):
        got.append((k.get('task'), k.get('rep')))
    for p in sorted(set(got), key=str):
        if got.count(p) > 1:
            errs.append('key labels %d pairs as %s' % (got.count(p), p))
        if p not in want_pairs:
            errs.append('key pair %s is not in the frozen design' % (p,))
    for p in sorted(want_pairs - set(got)):
        errs.append('key has no pair for %s' % (p,))
    return errs


def freeze_ok(expect):
    p = subprocess.run([sys.executable, '-I', PREREG_PY, '--verify', '--expect', expect],
                       capture_output=True, text=True)
    return p.returncode == 0, p.stderr.strip()


def read_jsonl(path):
    rows = []
    with open(path, encoding='utf-8') as f:
        for n, line in enumerate(f, 1):
            if line.strip():
                try:
                    rows.append(json.loads(line))
                except ValueError as e:
                    raise SchemaError('%s:%d: not JSON (%s)' % (path, n, e))
    return rows


def refuse(msgs):
    for m in msgs:
        print('REFUSED: ' + m, file=sys.stderr)
    print('verdict=refused')
    return 1


def summary(runs, expect):
    if not os.path.isdir(runs):
        print('verdict: no runs directory: %s' % runs, file=sys.stderr)
        return 2
    ok, err = freeze_ok(expect)
    if not ok:
        return refuse(['the prereg freeze does not verify against --expect'] + err.splitlines())
    with open(PREREG, encoding='utf-8') as f:
        fr = json.load(f)['frozen']
    want_pairs, want_cells = expected(fr)
    cells = []
    for name in sorted(os.listdir(runs)):
        cj = os.path.join(runs, name, 'cell.json')
        if os.path.isfile(cj):
            with open(cj, encoding='utf-8') as f:
                c = json.load(f)
            cells.append((name, (c.get('task'), c.get('rep'), c.get('arm'))))
    print('cells=%d' % len(cells))
    for arm in sorted({c[2] for _, c in cells}, key=str):
        print('cells_%s=%d' % (arm, sum(1 for _, c in cells if c[2] == arm)))
    errs = cell_errors(cells, want_cells)
    if errs:
        return refuse(['the runs directory does not hold the %d frozen cells' % len(want_cells)] + errs)
    jp, kp = os.path.join(runs, 'judged.jsonl'), os.path.join(runs, 'key.json')
    if not (os.path.isfile(jp) and os.path.isfile(kp)):
        print('judged=0')
        return 0
    try:
        rows = read_jsonl(jp)
        with open(kp, encoding='utf-8') as f:
            key = json.load(f)
        errs = key_errors(key, want_pairs)
        if errs:
            return refuse(['key.json does not cover the %d frozen pairs' % len(want_pairs)] + errs)
        res, disagree = outcomes(rows, key)
    except (SchemaError, ValueError, KeyError) as e:
        return refuse(['schema error: %s' % e])
    t = fr['threshold']
    pairs_total, min_wins = t['pairs'], t['min_arm_a_wins']
    if pairs_total != len(want_pairs):
        return refuse(['threshold.pairs %d is not the %d frozen pairs' % (pairs_total, len(want_pairs))])
    v, wins = overall(res, pairs_total, min_wins)
    print('judged=%d' % len(rows))
    for pair, o in res.items():
        print('pair %s %s' % (pair, o))
    print('disagreements=%d' % disagree)
    print('arm_a_wins=%d of %d (threshold %d of %d)' % (wins, len(res), min_wins, pairs_total))
    print('verdict=%s' % v)
    return 0


def selftest():
    fails = []

    def expect(name, got, want):
        ok = got == want
        print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else ': got %r, want %r' % (got, want)))
        if not ok:
            fails.append(name)

    def raises(name, fn):
        try:
            fn()
        except SchemaError:
            print('ok   ' + name)
            return
        print('FAIL ' + name + ': no SchemaError')
        fails.append(name)

    expect('inconclusive is a judge value', 'inconclusive' in JUDGE_VALUES, True)
    expect('inconclusive is a pair value', 'inconclusive' in PAIR_VALUES, True)
    expect('inconclusive is an overall verdict', 'inconclusive' in VERDICTS, True)
    raises('unknown verdict value is refused', lambda: parse_row({'pair': 'p1', 'pass': 1, 'verdict': 'draw', 'evidence': 'q'}))
    raises('missing evidence is refused', lambda: parse_row({'pair': 'p1', 'pass': 1, 'verdict': 'X', 'evidence': ''}))
    raises('a second verdict field is refused', lambda: parse_row({'pair': 'p1', 'pass': 1, 'verdict': 'X', 'evidence': 'q', 'unsure': True}))
    raises('pass 3 is refused', lambda: parse_row({'pair': 'p1', 'pass': 3, 'verdict': 'X', 'evidence': 'q'}))
    raises('an unswapped key is refused', lambda: check_key({'p1': {'1': {'X': 'A', 'Y': 'B'}, '2': {'X': 'A', 'Y': 'B'}}}))
    expect('inconclusive + inconclusive stays inconclusive, not tie', pair_outcome('inconclusive', 'inconclusive'), ('inconclusive', False))
    expect('tie + inconclusive is inconclusive', pair_outcome('tie', 'inconclusive'), ('inconclusive', False))
    expect('tie + tie is tie', pair_outcome('tie', 'tie'), ('tie', False))
    expect('A + B disagreement is inconclusive, counted', pair_outcome('A', 'B'), ('inconclusive', True))
    expect('A + tie disagreement is inconclusive, counted', pair_outcome('A', 'tie'), ('inconclusive', True))
    expect('missing pass is inconclusive', pair_outcome('A', None), ('inconclusive', False))
    key = {'p1': {'1': {'X': 'A', 'Y': 'B'}, '2': {'X': 'B', 'Y': 'A'}}}
    rows = [{'pair': 'p1', 'pass': 1, 'verdict': 'X', 'evidence': 'q'},
            {'pair': 'p1', 'pass': 2, 'verdict': 'Y', 'evidence': 'q'}]
    expect('swapped labels unmap to the same arm', outcomes(rows, key), ({'p1': 'A'}, 0))
    rows2 = [{'pair': 'p1', 'pass': 1, 'verdict': 'X', 'evidence': 'q'},
             {'pair': 'p1', 'pass': 2, 'verdict': 'X', 'evidence': 'q'}]
    expect('same label in both passes is a disagreement', outcomes(rows2, key), ({'p1': 'inconclusive'}, 1))
    raises('a duplicate pass is refused', lambda: outcomes(rows + rows[:1], key))
    six = lambda xs: {'p%d' % i: o for i, o in enumerate(xs)}
    expect('5 of 6 A wins promotes', overall(six(['A'] * 5 + ['B']), 6, 5), ('promote', 5))
    expect('6 of 6 A wins promotes', overall(six(['A'] * 6), 6, 5), ('promote', 6))
    expect('4 of 6 A wins is inconclusive', overall(six(['A'] * 4 + ['tie', 'B']), 6, 5), ('inconclusive', 4))
    expect('4 A wins + 2 inconclusive is inconclusive', overall(six(['A'] * 4 + ['inconclusive'] * 2), 6, 5), ('inconclusive', 4))
    expect('5 A wins of 5 judged pairs misses the floor', overall(six(['A'] * 5), 6, 5), ('inconclusive', 5))
    expect('B winning every pair is still inconclusive', overall(six(['B'] * 6), 6, 5), ('inconclusive', 0))
    expect('prereg threshold is 5 of 6', threshold(), (6, 5))
    fr = {'tasks': [{'id': 'T01'}, {'id': 'T02'}], 'repetitions': 1, 'arms': [{'id': 'A'}, {'id': 'B'}]}
    wp, wc = expected(fr)
    full = [('c%d' % i, c) for i, c in enumerate(sorted(wc))]
    expect('a full cell set passes', cell_errors(full, wc), [])
    expect('no cells is refused', bool(cell_errors([], wc)), True)
    expect('a missing cell is refused', bool(cell_errors(full[1:], wc)), True)
    expect('a duplicated cell is refused', bool(cell_errors(full[1:] + full[2:3], wc)), True)
    expect('a full key passes', key_errors({'p1': {'task': 'T01', 'rep': 1}, 'p2': {'task': 'T02', 'rep': 1}}, wp), [])
    expect('a key with every pair on one task is refused',
           bool(key_errors({'p1': {'task': 'T01', 'rep': 1}, 'p2': {'task': 'T01', 'rep': 1}}, wp)), True)
    print('selftest: %d failed' % len(fails))
    return 1 if fails else 0


def main(argv):
    if argv[1:] == ['--selftest']:
        return selftest()
    if len(argv) == 5 and argv[1] == '--summary' and argv[3] == '--expect' and re.fullmatch(r'[0-9a-f]{64}', argv[4]):
        return summary(argv[2], argv[4])
    print('usage: python3 -I verdict.py --selftest | --summary <runs-dir> --expect SHA256', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
