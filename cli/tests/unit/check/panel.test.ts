import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergePanel, runPanel, type PanelOptions } from '../../../src/check/panel'
import { CLI, CLI_ROOT, FIXTURES, replayEnv } from './replay'

// Golden parity for `zstack-cli check panel` against the retired panel-merge script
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
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-panel-')))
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

const OPTS: PanelOptions = { base: BASE, head: HEAD, budget: 1000n }
const flags = ['--base', BASE, '--head', HEAD, '--budget', '1000']

function run(texts: (string | null)[], extra: Partial<PanelOptions> = {}) {
  const { dir, paths } = writeReports(texts)
  const got = mergePanel(paths, { ...OPTS, ...extra })
  return { ...got, stdout: got.stdout.replaceAll(dir, '<DIR>'), stderr: got.stderr.replaceAll(dir, '<DIR>') }
}

function replay(c: PanelCase) {
  const { dir } = writeReports(c.reports.map((r) => (r === null ? null : JSON.stringify(r))))
  expect(c.argv.slice(0, 6)).toEqual(flags)
  const got = mergePanel(c.argv.slice(6).map((a) => a.replaceAll('<DIR>', dir)), OPTS)
  return { stdout: got.stdout.replaceAll(dir, '<DIR>'), stderr: got.stderr.replaceAll(dir, '<DIR>'), rc: got.rc }
}

const report = (name: string, findings: object[] = [], extra: object = {}) =>
  JSON.stringify({ reviewer: name, model: 'm', base_sha: BASE, head_sha: HEAD, tokens: 100, status: 'ok', findings, ...extra })

describe('zstack-cli check panel: panel-merge golden parity', () => {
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
      rc = await runPanel(c.argv.slice(6).map((a) => a.replaceAll('<DIR>', dir)), OPTS)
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
    const args = [...flags, ...paths]
    const want = mergePanel(paths, OPTS)
    expect(want.rc).toBe(0)
    expect(want.stdout.length).toBeGreaterThan(200_000)
    const quoted = args.map((a) => `"${a}"`).join(' ')
    // A slow reader: the pipe fills while zstack-cli is about to exit.
    const r = spawnSync('bash', ['-c', `"${process.execPath}" "${CLI}" check panel ${quoted} | (sleep 1; cat); echo "rc=\${PIPESTATUS[0]}"`], { cwd: dir, env: replayEnv(), encoding: 'utf8', maxBuffer: 1 << 26 })
    expect(r.stdout).toBe(`${want.stdout}rc=0\n`)
    expect(r.stderr).toBe(want.stderr)
  }, 30000)
})

// These pin what the 11 goldens do not exercise: how a report's values are judged and
// printed. The bytes come from the retired panel-merge script, except the `bad report:` reasons.
describe('zstack-cli check panel: report values', () => {
  test('tokens: a float is a bad report, a bool counts as an integer', () => {
    const got = run([report('r1', [], { tokens: 100.0 }).replace('"tokens":100', '"tokens":100.0'), report('r2', [], { tokens: true })])
    const doc = JSON.parse(got.stdout)
    expect(doc.rejected).toEqual([{ reviewer: 'r1', reason: 'bad report: Expected bigint | boolean at ["tokens"]' }])
    expect(doc.tokens).toBe(1)
    expect(got.stderr).toBe('panel: degraded (1/2)\n')
  })

  test('a status that is not text is a bad report', () => {
    const noStatus = JSON.stringify({ reviewer: 'r1', base_sha: BASE, head_sha: HEAD, tokens: 1 })
    const got = run([noStatus, report('r2', [], { status: true }), report('r3').replace('"status":"ok"', '"status":["a", 1, null, 1.5e16, "it\'s", {"k": -0.0}]')])
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'bad report: Missing key at ["status"]',
      'bad report: Expected string at ["status"]',
      'bad report: Expected string at ["status"]',
    ])
  })

  test('unreadable reports keep the reasons the retired script gave', () => {
    const { dir, paths } = writeReports(['{"a": 1,}', null, '\xff'.replace('\xff', ''), '[1]'])
    writeFileSync(paths[2] as string, Buffer.from([0xff, 0xfe]))
    mkdirSync(join(dir, 'sub'))
    const got = mergePanel(paths.slice(0, 3), OPTS)
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'unavailable: JSONDecodeError',
      'unavailable: FileNotFoundError',
      'unavailable: UnicodeDecodeError',
    ])
    const more = mergePanel([paths[3] as string, join(dir, 'sub'), '﻿'], OPTS)
    expect(JSON.parse(more.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'unavailable: not an object',
      'unavailable: IsADirectoryError',
      'unavailable: FileNotFoundError',
    ])
  })

  test('a BOM-prefixed report is a JSONDecodeError', () => {
    const got = run(['﻿' + report('r1')])
    expect(JSON.parse(got.stdout).rejected).toEqual([{ reviewer: '<DIR>/r0.json', reason: 'unavailable: JSONDecodeError' }])
  })

  test('a string left open, or a key that is not a string, is no JSON', () => {
    const open = (evidence: string) => report('r1').replace('"findings":[]', `"findings":[{"axis":"Spec","severity":"major","file":"f","evidence":"${evidence}}]`)
    const key = (x: string) => report('r1').replace('"findings":[]', `"x":${x},"x":3,"findings":[]`)
    for (const bad of ['"a', open('group \\1'), open('\\NaN'), open('\\-Infinity'), open('a'), key('{1:2}'), key('{NaN :2}'), key('[{"a":{-1.5\n:2}}]')]) {
      const got = run([bad, report('r2')])
      expect(got.stderr, bad).toBe('panel: degraded (1/2)\n')
      expect(JSON.parse(got.stdout).rejected).toEqual([{ reviewer: '<DIR>/r0.json', reason: 'unavailable: JSONDecodeError' }])
    }
  })

  test('a path the system cannot open is a rejected report, not a crash', () => {
    const got = mergePanel(['/'.padEnd(5001, 'a')], OPTS)
    expect([got.rc, JSON.parse(got.stdout).rejected[0].reason]).toEqual([0, 'unavailable: OSError'])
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
    const got = run([report('r1', [], { diff_hash: 'h' }), report('r2', [], { diff_hash: 'x' })], { diffHash: 'h' })
    expect(JSON.parse(got.stdout).rejected).toEqual([{ reviewer: 'r2', reason: 'diff hash mismatch' }])
  })

  test('bad findings and findings without file or requirement are rejected', () => {
    const f = { axis: 'Spec', file: '', severity: 'major', evidence: 'e' }
    const got = run([report('r1', [{ ...f, axis: 'Other' }]), report('r2', [f]), report('r3', [{ ...f, req_id: 'R1' }])])
    expect(JSON.parse(got.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual([
      'bad report: Expected "Spec" | "Standards" at ["axis"] in finding 0',
      'bad report: Expected a file, or a req_id on the Spec axis in finding 0',
    ])
    const proto = run([report('r1', [{ ...f, req_id: 'R1', severity: 'constructor' }]), report('r2', [{ ...f, req_id: 'R1', severity: 'toString' }])])
    expect(JSON.parse(proto.stdout).rejected.map((r: { reason: string }) => r.reason)).toEqual(Array(2).fill('bad report: Expected "critical" | "major" | "minor" at ["severity"] in finding 0'))
  })

  test('ordering compares file names by code point', () => {
    const f = (file: string) => ({ axis: 'Standards', file, line_start: 1, line_end: 1, severity: 'major', evidence: 'e' })
    const got = run([report('r1', [f('￿'), f('😀'), f('b')])])
    expect(JSON.parse(got.stdout).findings.map((x: { file: string }) => x.file)).toEqual(['b', '￿', '😀'])
  })

  test('findings nothing can iterate or order throw, which the CLI turns into exit 3', () => {
    expect(() => run([report('r1', ['x' as unknown as object])])).toThrow('finding 0 is not an object')
    const f = { axis: 'Standards', file: 'a', line_start: 1, line_end: 'x', severity: 'major', evidence: 'e' }
    expect(() => run([report('r1', [f]), report('r2', [f])])).toThrow('a finding has a line that is not a number')
    const { dir, paths } = writeReports([report('r1', ['x' as unknown as object])])
    const r = spawnSync(process.execPath, [CLI, 'check', 'panel', ...flags, ...paths], { cwd: dir, env: replayEnv(), encoding: 'utf8' })
    expect([r.status, r.stdout, r.stderr]).toEqual([3, '', 'error: finding 0 is not an object\n'])
  })
})

describe('zstack-cli check panel: flags', () => {
  const zstackCli = (...argv: string[]) => {
    const r = spawnSync(process.execPath, [CLI, 'check', 'panel', ...argv], { env: replayEnv(), encoding: 'utf8' })
    return [r.status, r.stdout.split('\n')[0], r.stderr.split('\n')[0]]
  }

  test.each([
    [[...flags.slice(2), 'r'], 'Missing required flag: --base'],
    [flags, 'Missing required argument: report'],
    [[...flags.slice(0, 5), '-5', 'r'], 'Invalid value for flag --budget: "-5". Expected: a whole number'],
    [[...flags.slice(0, 5), '1_0', 'r'], 'Invalid value for flag --budget: "1_0". Expected: a whole number'],
    [[...flags, '--bas', 'x', 'r'], 'Unrecognized flag: --bas in command zstack-cli check panel'],
    [[...flags, '--base', 'x', 'r'], 'Invalid value for flag --base: "2 occurrences". Expected: at most 1 value'],
  ])('usage: %j', (argv, message) => {
    expect(zstackCli(...(argv as string[]))).toEqual([2, '', `error: ${message}`])
  })

  test('every flag reaches the merge', () => {
    const { paths } = writeReports([report('r1', [], { diff_hash: 'h' }), report('r2', [], { diff_hash: 'x' }), report('r3', [], { diff_hash: 'h' })])
    const args = ['check', 'panel', `--base=${BASE}`, `--head=${HEAD}`, '--diff-hash', 'h', '--budget', '150', ...paths]
    const r = spawnSync(process.execPath, [CLI, ...args], { env: replayEnv(), encoding: 'utf8' })
    expect(r.stdout).toBe(mergePanel(paths, { ...OPTS, diffHash: 'h', budget: 150n }).stdout)
    expect(JSON.parse(r.stdout).rejected.map((x: { reason: string }) => x.reason)).toEqual(['diff hash mismatch', 'over budget'])
  })
})

describe('zstack-cli check panel stays off the plan path (R9)', () => {
  test('panel.ts imports nothing from src/plan', () => {
    const src = readFileSync(join(CLI_ROOT, 'src', 'check', 'panel.ts'), 'utf8')
    expect(src.match(/^import .* from '([^']+)'/gm)).toEqual([
      "import { readFileSync } from 'node:fs'",
      "import * as Result from 'effect/Result'",
      "import * as Schema from 'effect/Schema'",
    ])
  })

  // Breaks every bundled Effect module inside a real release-flag binary, keeping its length:
  // a command that still works never loaded one.
  test('in the split release build the plan path never loads Effect', () => {
    const env = replayEnv()
    const printed = spawnSync(process.execPath, [join(CLI_ROOT, 'scripts', 'release.ts'), '--print-build-args'], { cwd: CLI_ROOT, env, encoding: 'utf8' })
    expect(printed.status, printed.stderr).toBe(0)
    const args = printed.stdout.trimEnd().split('\n')
    expect(args).toContain('--splitting')
    args.splice(args.indexOf('--target'), 2)
    const dir = reportDir()
    const binary = join(dir, 'zstack-cli')
    args[args.indexOf('--outfile') + 1] = binary
    const built = spawnSync(process.execPath, args, { cwd: CLI_ROOT, env, encoding: 'utf8' })
    expect(built.status, built.stderr).toBe(0)
    const zstackCli = (argv: string[]) => spawnSync(binary, argv, { cwd: dir, env, encoding: 'utf8' })
    const panelArgs = ['check', 'panel', '--base', 'a', '--head', 'b', '--budget', '5', 'absent.json']
    const users = [['--version'], panelArgs, ['check', 'proof', '--', 'true'], ['check', 'formal', '--', 'true']]
    for (const argv of users) expect(zstackCli(argv).status).toBe(0)

    const bytes = readFileSync(binary)
    const [comment, broken] = ['// node_modules/effect/', ')) node_modules/effect/']
    let hits = 0
    for (let at = bytes.indexOf(comment); at !== -1; at = bytes.indexOf(comment, at + 1)) {
      bytes.write(broken, at)
      hits++
    }
    expect(hits).toBeGreaterThan(0)
    writeFileSync(binary, bytes)
    if (process.platform === 'darwin') expect(spawnSync('codesign', ['--force', '--sign', '-', binary]).status).toBe(0)
    for (const argv of users) expect(zstackCli(argv).status, argv.join(' ')).not.toBe(0)
    expect(spawnSync('git', ['init', '-q', dir], { env }).status).toBe(0)
    for (const argv of [['plan', '--help'], ['plan', 'guard', '--staged']]) {
      const r = zstackCli(argv)
      expect(r.status, `zstack-cli ${argv.join(' ')}: ${r.stderr}`).toBe(0)
    }
  }, 60_000)
})
