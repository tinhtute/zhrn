"""Proves verdict.py parses the good fixture and refuses the planted bad row.

Run: python3 -I evals/distilled-blind/tests/test_verdict.py
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
VERDICT = os.path.join(os.path.dirname(HERE), 'verdict.py')
FIX = os.path.join(HERE, 'fixtures')


def run(*args):
    p = subprocess.run([sys.executable, '-I', VERDICT] + list(args), capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def main():
    fails = []

    def expect(name, cond, detail=''):
        print(('ok   ' if cond else 'FAIL ') + name)
        if not cond:
            fails.append(name)
            print('     ' + detail.replace('\n', '\n     '))

    rc, out = run('--selftest')
    expect('selftest exits 0', rc == 0, out)
    rc, out = run('--summary', os.path.join(FIX, 'runs-good'))
    expect('good fixture exits 0', rc == 0, out)
    expect('good fixture counts cells', 'cells=2' in out.splitlines(), out)
    expect('a disagreement is inconclusive, not tie', 'pair p06 inconclusive' in out and 'disagreements=1' in out, out)
    expect('5 of 6 agreed A wins promotes', 'verdict=promote' in out, out)
    rc, out = run('--summary', os.path.join(FIX, 'runs-bad'))
    expect('planted bad row exits 1', rc == 1 and 'draw' in out, out)
    rc, out = run('--summary', os.path.join(FIX, 'no-such-dir'))
    expect('missing runs directory exits 2', rc == 2, out)
    print('test_verdict: %d failed' % len(fails))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
