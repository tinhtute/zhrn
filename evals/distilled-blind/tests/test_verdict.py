"""Proves verdict.py and the freeze anchor refuse partial or unanchored data.

Run: python3 -I evals/distilled-blind/tests/test_verdict.py
"""
import importlib.util
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
VERDICT = os.path.join(ROOT, 'verdict.py')
PREREG_PY = os.path.join(ROOT, 'prereg.py')
FIX = os.path.join(HERE, 'fixtures')
with open(os.path.join(ROOT, 'prereg.json'), encoding='utf-8') as f:
    H = json.load(f)['frozen_sha256']  # the anchor the lead records in the plan Log
WRONG = '0' * 64


def run(script, *args):
    p = subprocess.run([sys.executable, '-I', script] + list(args), capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def main():
    fails = []

    def expect(name, cond, detail=''):
        print(('ok   ' if cond else 'FAIL ') + name)
        if not cond:
            fails.append(name)
            print('     ' + detail.replace('\n', '\n     ')[-1500:])

    rc, out = run(VERDICT, '--selftest')
    expect('selftest exits 0', rc == 0, out)

    good = os.path.join(FIX, 'runs-good')
    rc, out = run(VERDICT, '--summary', good, '--expect', H)
    expect('full 12-cell fixture exits 0', rc == 0, out)
    expect('full fixture counts 12 cells', 'cells=12' in out.splitlines(), out)
    expect('a disagreement is inconclusive, not tie', 'pair p06 inconclusive' in out and 'disagreements=1' in out, out)
    expect('5 of 6 agreed A wins promotes', 'verdict=promote' in out, out)

    rc, out = run(VERDICT, '--summary', good)
    expect('--summary without --expect is refused', rc == 2 and 'promote' not in out, out)
    rc, out = run(VERDICT, '--summary', good, '--expect', WRONG)
    expect('--summary with a wrong --expect is refused', rc != 0 and 'promote' not in out, out)

    for name, why in (('runs-nocells', 'no cell.json'), ('runs-11cells', 'one cell missing'),
                      ('runs-onetask', 'key labels all pairs T01 rep 1')):
        rc, out = run(VERDICT, '--summary', os.path.join(FIX, name), '--expect', H)
        expect('%s (%s) is refused without promote' % (name, why), rc == 1 and 'promote' not in out, out)

    for name, why, reason in (('runs-oldkey', 'key maps labels to arms without naming cells', 'must be {"cell"'),
                              ('runs-inverted', 'key flips every label arm against cell.json', 'but its cell.json says'),
                              ('runs-strrep', 'a cell.json rep is a string', 'rep an integer'),
                              ('runs-listkey', 'a key entry is a list', 'key p01 is not an object'),
                              ('runs-listarm', 'a cell.json arm is a list', 'rep an integer')):
        rc, out = run(VERDICT, '--summary', os.path.join(FIX, name), '--expect', H)
        expect('%s (%s) is refused cleanly, for that reason' % (name, why),
               rc == 1 and 'verdict=refused' in out and reason in out
               and 'promote' not in out and 'Traceback' not in out, out)

    rc, out = run(VERDICT, '--summary', os.path.join(FIX, 'runs-bad'), '--expect', H)
    expect('planted bad row exits 1', rc == 1 and 'draw' in out, out)
    rc, out = run(VERDICT, '--summary', os.path.join(FIX, 'no-such-dir'), '--expect', H)
    expect('missing runs directory exits 2', rc == 2, out)

    rc, out = run(PREREG_PY, '--verify', '--expect', H)
    expect('prereg --verify --expect <recorded hash> exits 0', rc == 0, out)
    rc, out = run(PREREG_PY, '--verify', '--expect', WRONG)
    expect('prereg --verify --expect <other hash> exits 1', rc == 1 and 'expected' in out, out)

    spec = importlib.util.spec_from_file_location('prereg_mod', PREREG_PY)
    pm = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(pm)
    with open(os.path.join(ROOT, 'prereg.json'), encoding='utf-8') as f:
        fr = json.load(f)['frozen']
    expect('frozen rule text matches the numbers', pm.rule_errors(fr) == [], str(pm.rule_errors(fr)))
    fr['threshold']['min_arm_a_wins'] = 4
    expect('min_arm_a_wins edited without the rule text is caught', pm.rule_errors(fr) != [], str(pm.rule_errors(fr)))

    print('test_verdict: %d failed' % len(fails))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
