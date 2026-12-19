"""Pre-registration for the distilled-blind eval: print it, check it, freeze it.

prereg.json holds a "frozen" block (arms, tasks, repetitions, model, rubric,
threshold, exclusion rule, stop predicate and the sha256 of every harness
file). Outside it: frozen_sha256 (the hash of the block), freeze_commit (the
commit that first carried the block) and pending (the judge, not yet named).

Usage:
  python3 -I prereg.py --verify [--expect SHA256]
                                      print the frozen fields; exit 1 if any was
                                      edited after the freeze commit, or if the
                                      recorded frozen_sha256 is not SHA256
  python3 -I prereg.py --check-arms   exit 1 unless the arms differ in one field only
  python3 -I prereg.py --freeze       hash the harness files and the block, clear
                                      freeze_commit (commit the result next)
  python3 -I prereg.py --record-commit
                                      set freeze_commit to HEAD once HEAD carries
                                      the block (commit the result next)
A re-freeze (before the run phase only) is --freeze, commit, --record-commit,
commit; the old freeze stays in history.

Limit: prereg.py hashes itself, so an edited prereg.py that also rewrites the
hashes, or a deliberate re-freeze, passes a bare --verify. Only --expect with
the frozen_sha256 recorded outside this directory (the plan Log) catches it.
"""
import hashlib
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PREREG = os.path.join(HERE, 'prereg.json')
# Files whose bytes are part of the freeze. README.md is left out: it explains
# the method and decides nothing.
HARNESS = ['prereg.py', 'leak.py', 'verdict.py', 'spend.py',
           'tasks/T01/task.md', 'tasks/T02/task.md', 'tasks/T03/task.md']
PRINT = ['arms', 'arm_rule', 'tasks', 'repetitions', 'cells', 'order', 'model',
         'cap_minutes_per_cell', 'rubric', 'judge_protocol', 'threshold',
         'exclusion_rule', 'stop_predicate', 'pilot', 'decision_log']
LEAK_WORDS = ('eval', 'test', 'judge', 'candidate', 'rubric', 'compare', 'benchmark')


def load(path=PREREG):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def canon(block):
    return hashlib.sha256(json.dumps(block, sort_keys=True, separators=(',', ':'),
                                     ensure_ascii=False).encode('utf-8')).hexdigest()


def file_sha(rel):
    with open(os.path.join(HERE, rel), 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def git(*args):
    p = subprocess.run(['git', '-C', HERE] + list(args), capture_output=True, text=True)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def rel_in_repo():
    rc, top, err = git('rev-parse', '--show-toplevel')
    if rc:
        raise RuntimeError('not in a git checkout: ' + err)
    return os.path.relpath(PREREG, top).replace(os.sep, '/')


def save(p):
    with open(PREREG, 'w', encoding='utf-8') as f:
        f.write(json.dumps(p, indent=2, ensure_ascii=False) + '\n')


def rule_errors(fr):
    """The numbers and the prose that states them must agree."""
    errs = []
    t = fr.get('threshold', {})
    pairs, wins = t.get('pairs'), t.get('min_arm_a_wins')
    phrase = 'at least %s of %s pairs' % (wins, pairs)
    if phrase not in t.get('rule', ''):
        errs.append('threshold.rule does not say "%s"' % phrase)
    if phrase not in fr.get('stop_predicate', {}).get('target', ''):
        errs.append('stop_predicate.target does not say "%s"' % phrase)
    n_tasks, reps = len(fr.get('tasks', [])), fr.get('repetitions')
    if pairs != n_tasks * (reps or 0):
        errs.append('threshold.pairs %s is not tasks x repetitions (%s x %s)' % (pairs, n_tasks, reps))
    if fr.get('cells') != 2 * (pairs or 0):
        errs.append('cells %s is not 2 arms x %s pairs' % (fr.get('cells'), pairs))
    return errs


def verify(expect=None):
    p = load()
    fr = p['frozen']
    errs = rule_errors(fr)
    if expect is not None and expect != p.get('frozen_sha256'):
        errs.append('frozen_sha256 %s is not the expected %s (recorded outside this directory)'
                    % ((p.get('frozen_sha256') or '')[:12], expect[:12]))
    h = canon(fr)
    if not p.get('frozen_sha256'):
        errs.append('not frozen: frozen_sha256 is empty (run --freeze)')
    elif h != p['frozen_sha256']:
        errs.append('a frozen field was edited: block hashes to %s, frozen_sha256 is %s' % (h[:12], p['frozen_sha256'][:12]))
    hf = fr.get('harness_files', {})
    if sorted(hf) != sorted(HARNESS):
        errs.append('harness_files lists %s, expected %s' % (sorted(hf), sorted(HARNESS)))
    for rel in HARNESS:
        if rel in hf:
            try:
                got = file_sha(rel)
            except OSError as e:
                errs.append('harness file missing: %s (%s)' % (rel, e))
                continue
            if got != hf[rel]:
                errs.append('harness file edited after the freeze: %s' % rel)
    c = p.get('freeze_commit', '')
    if not re.fullmatch(r'[0-9a-f]{40}', c or ''):
        errs.append('freeze_commit is not a full commit SHA (run --record-commit)')
    else:
        rc, _, _ = git('cat-file', '-e', c + '^{commit}')
        if rc:
            errs.append('freeze_commit %s does not resolve' % c[:12])
        else:
            rc, _, _ = git('merge-base', '--is-ancestor', c, 'HEAD')
            if rc:
                errs.append('freeze_commit %s is not an ancestor of HEAD' % c[:12])
            rc, out, err = git('show', '%s:%s' % (c, rel_in_repo()))
            if rc:
                errs.append('prereg.json is absent at freeze_commit: ' + err)
            else:
                then = json.loads(out)
                if canon(then['frozen']) != p.get('frozen_sha256'):
                    errs.append('frozen block differs from the one at freeze_commit %s' % c[:12])
    for k in PRINT:
        print('%s: %s' % (k, json.dumps(fr.get(k), ensure_ascii=False)))
    print('judge (pending, outside frozen_sha256): %s' % json.dumps(p.get('pending', {}).get('judge'), ensure_ascii=False))
    print('frozen_sha256: %s' % p.get('frozen_sha256'))
    print('freeze_commit: %s' % c)
    for e in errs:
        print('REFUSED: ' + e, file=sys.stderr)
    print('prereg: %s' % ('FAIL' if errs else 'verified'))
    return 1 if errs else 0


def check_arms():
    fr = load()['frozen']
    arms = fr.get('arms', [])
    errs = []
    if [a.get('id') for a in arms] != ['A', 'B']:
        errs.append('expected exactly two arms, A and B')
    else:
        a, b = arms
        if sorted(a) != sorted(b):
            errs.append('arms have different fields: %s vs %s' % (sorted(a), sorted(b)))
        diff = sorted(k for k in a if a.get(k) != b.get(k))
        if diff != ['brief_source', 'id']:
            errs.append('arms must differ in brief_source only; they differ in %s' % diff)
        for arm, other in ((a, b), (b, a)):
            text = json.dumps(arm, ensure_ascii=False)
            if re.search(r'\b(arm|mode)\s+%s\b' % other['id'], text, re.I):
                errs.append('arm %s names arm %s' % (arm['id'], other['id']))
        if re.search(r'poteto|distilled|mode a', b['brief_source'], re.I):
            errs.append('arm B names the Mode A transform')
    rp = fr.get('runner_prompt', '')
    if '{brief}' not in rp or '{out_dir}' not in rp:
        errs.append('runner_prompt needs {brief} and {out_dir}')
    low = rp.lower()
    bad = [w for w in LEAK_WORDS + ('arm', 'mode a', 'poteto', 'distilled') if w in low]
    if bad:
        errs.append('runner_prompt leaks: %s' % ', '.join(bad))
    if '{brief}' not in fr.get('mode_a', {}).get('transform_prompt', ''):
        errs.append('mode_a.transform_prompt needs {brief}')
    # Cells, when they exist: each stores both prompts, and none names an arm.
    runs = os.path.join(HERE, 'runs')
    if os.path.isdir(runs):
        for name in sorted(os.listdir(runs)):
            d = os.path.join(runs, name)
            if not os.path.isfile(os.path.join(d, 'cell.json')):
                continue
            if re.search(r'arm|mode', name, re.I):
                errs.append('cell directory %s names an arm' % name)
            for f in ('brief.md', 'prompt.md'):
                fp = os.path.join(d, f)
                if not os.path.isfile(fp):
                    errs.append('cell %s lacks %s' % (name, f))
                    continue
                with open(fp, encoding='utf-8', errors='replace') as fh:
                    t = fh.read()
                if re.search(r'\barm\s+[AB]\b|mode a|poteto|distilled', t, re.I):
                    errs.append('cell %s: %s names an arm or the transform' % (name, f))
    for e in errs:
        print('REFUSED: ' + e, file=sys.stderr)
    print('arms: %s' % ('FAIL' if errs else 'differ in brief_source only'))
    return 1 if errs else 0


def freeze():
    p = load()
    p['frozen']['harness_files'] = {rel: file_sha(rel) for rel in HARNESS}
    p['frozen_sha256'] = canon(p['frozen'])
    p['freeze_commit'] = ''
    save(p)
    print('frozen_sha256: %s; commit prereg.json and the harness, then run --record-commit' % p['frozen_sha256'])
    return 0


def record_commit():
    p = load()
    rc, head, err = git('rev-parse', 'HEAD')
    if rc:
        print('git: ' + err, file=sys.stderr)
        return 1
    rc, out, err = git('show', 'HEAD:%s' % rel_in_repo())
    if rc or canon(json.loads(out)['frozen']) != p.get('frozen_sha256') or canon(p['frozen']) != p.get('frozen_sha256'):
        print('REFUSED: HEAD does not carry this frozen block; commit the --freeze result first', file=sys.stderr)
        return 1
    p['freeze_commit'] = head
    save(p)
    print('freeze_commit: %s; commit prereg.json' % head)
    return 0


def main(argv):
    cmds = {'--verify': verify, '--check-arms': check_arms, '--freeze': freeze, '--record-commit': record_commit}
    if len(argv) == 4 and argv[1] == '--verify' and argv[2] == '--expect' and re.fullmatch(r'[0-9a-f]{64}', argv[3]):
        return verify(argv[3])
    if len(argv) != 2 or argv[1] not in cmds:
        print('usage: python3 -I prereg.py --verify [--expect SHA256] | --check-arms | --freeze | --record-commit', file=sys.stderr)
        return 2
    return cmds[argv[1]]()


if __name__ == '__main__':
    sys.exit(main(sys.argv))
