import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { panel, PyCrash, runPanel } from '../../../src/check/panel'
import { CLI, CLI_ROOT, FIXTURES, replayEnv } from './replay'

// Golden parity for `zhrn check panel` against the retired panel-merge script
// (cli/tests/fixtures/check/panel-merge-cases, captured from its retired fixture test).
// Replay per MANIFEST.md: reports[i] is written to <DIR>/r<i>.json (null leaves it
// absent), <DIR> in argv is the report dir, and stdout/stderr map the dir back to <DIR>.
// No named exceptions: every case must match byte for byte.

interface PanelCase {
  name: string
  reports: (unknown | null)[]
  argv: string[]
  stdout: string
  stderr: string
  rc: number
}

const CASES_DIR = join(FIXTURES, 'panel-merge-cases')
const cases = readdirSync(CASES_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), 'utf8')) as PanelCase)

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function reportDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'zhrn-panel-')))
  dirs.push(dir)
  return dir
}

/** Write raw report texts (null: absent) as r<i>.json; returns the dir and the paths. */
function writeReports(texts: (string | null)[]): { dir: string; paths: string[] } {
  const dir = reportDir()
  const paths = texts.map((t, i) => {
    const p = join(dir, `r${i}.json`)
    if (t !== null) writeFileSync(p, t)
    return p
  })
  return { dir, paths }
}

const BASE = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)

function run(texts: (string | null)[], budget = '1000', extra: string[] = []) {
  const { dir, paths } = writeReports(texts)
  const got = panel(['--base', BASE, '--head', HEAD, ...extra, '--budget', budget, ...paths])
  return { ...got, stdout: got.stdout.replaceAll(dir, '<DIR>'), stderr: got.stderr.replaceAll(dir, '<DIR>') }
}

function replay(c: PanelCase) {
  const { dir } = writeReports(c.reports.map((r) => (r === null ? null : JSON.stringify(r))))
  const got = panel(c.argv.map((a) => a.replaceAll('<DIR>', dir)))
  return { stdout: got.stdout.replaceAll(dir, '<DIR>'), stderr: got.stderr.replaceAll(dir, '<DIR>'), rc: got.rc }
}

const report = (name: string, findings: object[] = [], extra: object = {}) =>
  JSON.stringify({ reviewer: name, model: 'm', base_sha: BASE, head_sha: HEAD, tokens: 100, status: 'ok', findings, ...extra })

describe('zhrn check panel: panel-merge golden parity', () => {
  test('the panel-merge goldens are present', () => {
    expect(cases.length).toBe(11)
  })

  for (const c of cases) {
    test(c.name, () => {
      const got = replay(c)
      expect(got.stdout).toBe(c.stdout)
      expect(got.stderr).toBe(c.stderr)
      expect(got.rc).toBe(c.rc)
    })
  }

  test('runPanel writes the same bytes to stdout and stderr and resolves the rc', async () => {
    const c = cases.find((x) => x.name === 'distinct-findings-not-merged') as PanelCase
    const { dir } = writeReports(c.reports.map((r) => (r === null ? null : JSON.stringify(r))))
    const out: string[] = []
    const err: string[] = []
    const ow = process.stdout.write
    const ew = process.stderr.write
    process.stdout.write = ((s: string) => out.push(s) > 0) as typeof process.stdout.write
    process.stderr.write = ((s: string) => err.push(s) > 0) as typeof process.stderr.write
    let rc: number
    try {
      rc = await runPanel(c.argv.map((a) => a.replaceAll('<DIR>', dir)))
    } finally {
      process.stdout.write = ow
      process.stderr.write = ew
    }
    expect(out.join('').replaceAll(dir, '<DIR>')).toBe(c.stdout)
    expect(err.join('').replaceAll(dir, '<DIR>')).toBe(c.stderr)
    expect(rc).toBe(c.rc)
  })

  test('panel output larger than a pipe buffer arrives whole through a pipe', () => {
    const finding = { axis: 'Spec', severity: 'minor', file: 'src/a.ts', line_start: 1, line_end: 1, evidence: 'x'.repeat(200_000) }
    const { dir, paths } = writeReports([report('r1', [finding]), report('r2', [finding])])
    const args = ['--base', BASE, '--head', HEAD, '--budget', '1000', ...paths]
    const want = panel(args)
    expect(want.rc).toBe(0)
    expect(want.stdout.length).toBeGreaterThan(200_000)
    const quoted = args.map((a) => `"${a}"`).join(' ')
    // A slow reader: the pipe fills while zhrn is about to exit.
    const r = spawnSync('bash', ['-c', `"${process.execPath}" "${CLI}" check panel ${quoted} | (sleep 1; cat); echo "rc=\${PIPESTATUS[0]}"`], { cwd: dir, env: replayEnv(), encoding: 'utf8', maxBuffer: 1 << 26 })
    expect(r.stdout).toBe(`${want.stdout}rc=0\n`)
    expect(r.stderr).toBe(want.stderr)
  }, 30000)
})

// The retired panel-merge fixture test asserted nothing beyond what the 11 goldens hold
// (each of its tests was one golden). These pin the Python semantics the goldens
// do not exercise; expected bytes were checked against the retired panel-merge script (Python 3.15).
describe('zhrn check panel: Python semantics', () => {
  test('tokens: a float is "tokens missing", a bool counts as an int', () => {
    const got = run([report('r1', [], { tokens: 100.0 }).replace('"tokens":100', '"tokens":100.0'), report('r2', [], { tokens: true })])
    const doc = JSON.parse(got.stdout)
    expect(doc.rejected).toEqual([{ reviewer: 'r1', reason: 'tokens missing' }])
    expect(doc.tokens).toBe(1)
    expect(got.stderr).toBe('panel: degraded (1/2)\n')
  })

  test('status reasons use Python str(): None, True, lists', () => {
    const noStatus = JSON.stringify({ reviewer: 'r1', base_sha: BASE, head_sha: HEAD, tokens: 1 })
    const got = run([noStatus, report('r2', [], { status: true }), report('r3').replace('"status":"ok"', '"status":["a", 1, null, 1.5e16, "it\'s", {"k": -0.0}]')])
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'status: None',
      'status: True',
      "status: ['a', 1, None, 1.5e+16, \"it's\", {'k': -0.0}]",
    ])
  })

  test('unreadable reports name the Python exception class', () => {
    const { dir, paths } = writeReports(['{"a": 1,}', null, '\xff'.replace('\xff', ''), '[1]'])
    writeFileSync(paths[2] as string, Buffer.from([0xff, 0xfe]))
    mkdirSync(join(dir, 'sub'))
    const got = panel(['--base', BASE, '--head', HEAD, '--budget', '5', paths[0] as string, paths[1] as string, paths[2] as string])
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'unavailable: JSONDecodeError',
      'unavailable: FileNotFoundError',
      'unavailable: UnicodeDecodeError',
    ])
    const more = panel(['--base', BASE, '--head', HEAD, '--budget', '5', paths[3] as string, join(dir, 'sub'), '﻿'])
    expect(JSON.parse(more.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'unavailable: not an object',
      'unavailable: IsADirectoryError',
      'unavailable: FileNotFoundError',
    ])
  })

  test('a BOM-prefixed report is a JSONDecodeError, as in Python', () => {
    const got = run(['﻿' + report('r1')])
    expect(JSON.parse(got.stdout).rejected).toEqual([{ reviewer: '<DIR>/r0.json', reason: 'unavailable: JSONDecodeError' }])
  })

  test('output keeps key order, int/float spelling and ensure_ascii escapes', () => {
    const finding = '{"axis": "Standards", "file": "é/😀\\u007f\\t", "2": 1.0, "line_start": 1e20, "line_end": 1e16, "severity": "minor", "evidence": "x", "1": -0, "severity": "major", "w": 0.00001, "n": NaN}'
    const text = `{"reviewer": "r1", "base_sha": "${BASE}", "head_sha": "${HEAD}", "tokens": 1, "status": "ok", "findings": [${finding}]}`
    const got = run([text])
    expect(got.stdout).toBe(`{
  "panel": "degraded (1/1)",
  "valid": [
    "r1"
  ],
  "rejected": [],
  "tokens": 1,
  "findings": [
    {
      "axis": "Standards",
      "file": "\\u00e9/\\ud83d\\ude00\\u007f\\t",
      "2": 1.0,
      "line_start": 1e+20,
      "line_end": 1e+16,
      "severity": "major",
      "evidence": "x",
      "1": 0,
      "w": 1e-05,
      "n": NaN,
      "reviewer": "r1",
      "agreed": "1/1"
    }
  ]
}
`)
  })

  test('--diff-hash rejects a mismatching report', () => {
    const got = run([report('r1', [], { diff_hash: 'h' }), report('r2', [], { diff_hash: 'x' })], '1000', ['--diff-hash', 'h'])
    expect(JSON.parse(got.stdout).rejected).toEqual([{ reviewer: 'r2', reason: 'diff hash mismatch' }])
  })

  test('bad findings and findings without file or requirement are rejected', () => {
    const f = { axis: 'Spec', file: '', severity: 'major', evidence: 'e' }
    const got = run([report('r1', [{ ...f, axis: 'Other' }]), report('r2', [f]), report('r3', [{ ...f, req_id: 'R1' }])])
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual(['bad finding', 'finding without file or requirement'])
    const proto = run([report('r1', [{ ...f, req_id: 'R1', severity: 'constructor' }]), report('r2', [{ ...f, req_id: 'R1', severity: 'toString' }])])
    expect(JSON.parse(proto.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual(['bad finding', 'bad finding'])
  })

  test('ordering compares file names by code point', () => {
    const f = (file: string) => ({ axis: 'Standards', file, line_start: 1, line_end: 1, severity: 'major', evidence: 'e' })
    const got = run([report('r1', [f('￿'), f('😀'), f('b')])])
    expect(JSON.parse(got.stdout).findings.map((x: { file: string }) => x.file)).toEqual(['b', '￿', '😀'])
  })

  test('a finding that is not an object crashes, as the script does', () => {
    expect(() => run([report('r1', ['x' as unknown as object])])).toThrow(PyCrash)
    const f = { axis: 'Standards', file: 'a', line_start: 1, line_end: 'x', severity: 'major', evidence: 'e' }
    expect(() => run([report('r1', [f]), report('r2', [f])])).toThrow("can only concatenate str (not \"int\") to str")
  })
})

describe('zhrn check panel: argparse usage errors (rc 2)', () => {
  const usage = `usage: zhrn check panel [-h] --base BASE --head HEAD [--diff-hash DIFF_HASH]
                        --budget BUDGET
                        reports [reports ...]
`
  const err = (msg: string) => ({ stdout: '', stderr: `${usage}zhrn check panel: error: ${msg}\n`, rc: 2 })
  const ok = ['--base', 'a', '--head', 'b']

  test.each([
    [[], 'the following arguments are required: --base, --head, --budget, reports'],
    [[...ok, '--budget', 'x', 'r'], "argument --budget: invalid int value: 'x'"],
    [[...ok, '--budget', '5'], 'the following arguments are required: reports'],
    [[...ok, '--budget', '5', '--zz', 'r'], 'unrecognized arguments: --zz'],
    [['--b', 'a'], 'ambiguous option: --b could match --base, --budget'],
    [['--base'], 'argument --base: expected one argument'],
    [['--base', '-a', '--head', 'b', '--budget', '5', 'r'], 'argument --base: expected one argument'],
    [['--base', 'a', 'r1', '--head', 'b', 'r2', '--budget', '5'], 'unrecognized arguments: r2'],
    [[...ok, '--budget', '5', 'r', '--zz', '--yy=1', 'q'], 'unrecognized arguments: --zz --yy=1 q'],
    [[...ok, '--budget', '5', 'r', '--he'], 'ambiguous option: --he could match --help, --head'],
    [[...ok, '--budget', 'x', '-h'], "argument --budget: invalid int value: 'x'"],
    [['--budget', 'x', '--b', 'y'], "argument --budget: invalid int value: 'x'"],
    [['--base', '--b'], 'argument --base: expected one argument'],
    [['-h=x'], "argument -h/--help: ignored explicit argument 'x'"],
  ])('%j', (argv, msg) => {
    expect(panel(argv as string[])).toEqual(err(msg as string))
  })

  test('accepted forms: --opt=value, abbreviations, negative budget, -- and later duplicates', () => {
    for (const argv of [
      ['--base=a', '--head', 'b', '--bud', '1_0', '/nonexistent'],
      [...ok, '--budget', '-5', '/nonexistent'],
      [...ok, '--budget', ' 7 ', '/nonexistent'],
      [...ok, '--budget', '5', '/nonexistent', '--', '/nonexistent2'],
      [...ok, '--budget', '5', '/nonexistent', '--base', 'c'],
    ]) {
      const got = panel(argv)
      expect(got.rc).toBe(0)
      expect(got.stderr).toMatch(/^panel: degraded \(0\/[12]\)\n$/)
    }
  })

  test('-h prints help on stdout, rc 0', () => {
    for (const argv of [[...ok, '--budget', '5', '-h'], ['-hfoo'], ['--zz', '--help']]) {
      const got = panel(argv)
      expect(got.rc).toBe(0)
      expect(got.stderr).toBe('')
      expect(got.stdout).toStartWith(usage)
    }
    const got = panel(['-h'])
    expect(got.stdout).toContain('Merge multi-model panel reports per check-review.md § Multi-model panel.')
  })
})

describe('zhrn check panel stays off the plan path (R9)', () => {
  test('panel.ts imports nothing from src/plan', () => {
    const src = readFileSync(join(CLI_ROOT, 'src', 'check', 'panel.ts'), 'utf8')
    expect(src.match(/^import .* from '([^']+)'/gm)).toEqual(["import { readFileSync } from 'node:fs'"])
  })
})
