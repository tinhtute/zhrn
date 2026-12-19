"""Proves leak.py fires on the planted fixture and stays quiet on clean input.

Run: python3 -I evals/distilled-blind/tests/test_leak.py
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
LEAK = os.path.join(ROOT, 'leak.py')
FIX = os.path.join(HERE, 'fixtures')


def run(path):
    p = subprocess.run([sys.executable, '-I', LEAK, path], capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def main():
    fails = []

    def expect(name, cond, detail=''):
        print(('ok   ' if cond else 'FAIL ') + name)
        if not cond:
            fails.append(name)
            if detail:
                print('     ' + detail.replace('\n', '\n     '))

    rc, out = run(os.path.join(FIX, 'leaky'))
    expect('planted fixture exits 1', rc == 1, out)
    expect('text leak is reported (judge in T09/task.md)', 'T09/task.md' in out and 'judge' in out, out)
    expect('directory-name leak is reported (candidate-2)', 'candidate-2' in out and 'candidate' in out, out)

    rc, out = run(os.path.join(FIX, 'leaky-unicode'))
    expect('unicode fixture exits 1', rc == 1, out)
    expect('zero-width split word is found (T21)', 'T21/task.md:3 (text): judge' in out, out)
    expect('fullwidth word folds under NFKC (T22)', 'T22/task.md:3 (text): judge' in out, out)
    expect('non-ASCII letter is refused (T23)', 'T23/task.md:3 (text): non-ASCII letter' in out, out)
    for t, mark in (('T24', 'U+034F'), ('T25', 'U+FE0F'), ('T26', 'U+0336')):
        expect('word split by %s is found (%s)' % (mark, t), '%s/task.md:3 (text): judge' % t in out, out)
        expect('%s is reported as a hidden character (%s)' % (mark, t), '%s/task.md:3 (text): hidden character' % t in out, out)

    rc, out = run(os.path.join(FIX, 'leaky-link'))
    expect('symlink fixture exits 1', rc == 1 and 'T31/task.md (name): symlink' in out, out)

    rc, out = run(os.path.join(FIX, 'clean'))
    expect('clean fixture exits 0', rc == 0, out)

    rc, out = run(os.path.join(ROOT, 'tasks'))
    expect('real task set exits 0', rc == 0, out)

    rc, out = run(os.path.join(FIX, 'no-such-dir'))
    expect('missing directory exits 2', rc == 2, out)

    print('test_leak: %d failed' % len(fails))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
