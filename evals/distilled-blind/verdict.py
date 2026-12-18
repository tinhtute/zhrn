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

Usage:
  python3 -I verdict.py --selftest
  python3 -I verdict.py --summary <runs-dir>
Exit: 0 ok, 1 schema or key error, 2 usage error.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PREREG = os.path.join(HERE, 'prereg.json')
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


def summary(runs):
    if not os.path.isdir(runs):
        print('verdict: no runs directory: %s' % runs, file=sys.stderr)
        return 2
    cells = {}
    for name in sorted(os.listdir(runs)):
        cj = os.path.join(runs, name, 'cell.json')
        if os.path.isfile(cj):
            with open(cj, encoding='utf-8') as f:
                c = json.load(f)
            cells[name] = c.get('arm', '?')
    print('cells=%d' % len(cells))
    for arm in sorted(set(cells.values())):
        print('cells_%s=%d' % (arm, sum(1 for a in cells.values() if a == arm)))
    jp, kp = os.path.join(runs, 'judged.jsonl'), os.path.join(runs, 'key.json')
    if not (os.path.isfile(jp) and os.path.isfile(kp)):
        print('judged=0')
        return 0
    try:
        rows = read_jsonl(jp)
        with open(kp, encoding='utf-8') as f:
            key = json.load(f)
        res, disagree = outcomes(rows, key)
    except (SchemaError, ValueError, KeyError) as e:
        print('verdict: schema error: %s' % e, file=sys.stderr)
        return 1
    pairs_total, min_wins = threshold()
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
    print('selftest: %d failed' % len(fails))
    return 1 if fails else 0


def main(argv):
    if argv[1:] == ['--selftest']:
        return selftest()
    if len(argv) == 3 and argv[1] == '--summary':
        return summary(argv[2])
    print('usage: python3 -I verdict.py --selftest | --summary <runs-dir>', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
