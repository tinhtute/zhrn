#!/usr/bin/env bun
// Which test catches which break: plants one break at a time in scratch copies of this checkout and
// records the tests that fail. `scripts/ci/measure-tests.sh` is the entry point and holds the usage.
//
// A break changes one place in cli/src: an `if` that always or never holds, `&&` for `||`, `===` for `!==`,
// or the reverse. It is named by its text, `<file>\t<operator>\t<nth>\t<line of code>`, so it survives moved lines
// and is reported as gone when the line itself changes.
// A test that catches no planted break may still be needed: only what was planted is shown.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

const CLI = join(import.meta.dir, '..', '..')
const ROOT = join(CLI, '..')
const RECORD = join(import.meta.dir, 'test-cleanup.tsv')
const LIMIT_MS = 120_000

export type Break = { file: string; op: string; nth: number; code: string }
type Suite = { id: string; cmd: string[]; loads: (file: string) => boolean }

// ── Breaks ────────────────────────────────────────────────────────────────────

/** The end of the parenthesis that opens at `open`, skipping strings; -1 when it does not close. */
function closing(text: string, open: number): number {
  let depth = 0
  let quote = ''
  for (let i = open; i < text.length; i++) {
    const c = text[i]!
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if (c === "'" || c === '"' || c === '`') quote = c
    else if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i
  }
  return -1
}

const SWAPS: [string, RegExp, string][] = [
  ['or', / && /g, ' || '],
  ['and', / \|\| /g, ' && '],
  ['differs', / === /g, ' !== '],
  ['equals', / !== /g, ' === '],
]

/** Every break of `text`, with the broken text; a break that no longer parses is left out. */
export function breaksOf(file: string, text: string): (Break & { broken: string })[] {
  const out: (Break & { broken: string })[] = []
  const parser = new Bun.Transpiler({ loader: 'ts' })
  const seen = new Map<string, number>()
  const add = (op: string, at: number, end: number, to: string): void => {
    const code = text.slice(text.lastIndexOf('\n', at) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1).trim()
    if (/^(\/\/|\*|\/\*)/.test(code)) return
    const key = `${op}\t${code}`
    const nth = (seen.get(key) ?? 0) + 1
    seen.set(key, nth)
    const broken = text.slice(0, at) + to + text.slice(end)
    try {
      parser.scan(broken)
    } catch {
      return
    }
    out.push({ file, op, nth, code, broken })
  }
  for (const m of text.matchAll(/\bif \(/g)) {
    const open = m.index + 3
    const end = closing(text, open)
    if (end < 0) continue
    // The condition still runs, so a break never removes a side effect or a narrowing the type checker needs.
    add('never', open, end + 1, `((${text.slice(open + 1, end)}) && false)`)
    add('always', open, end + 1, `((${text.slice(open + 1, end)}) || true)`)
  }
  for (const [op, from, to] of SWAPS) for (const m of text.matchAll(from)) add(op, m.index, m.index + m[0].length, to)
  return out
}

const idOf = (b: Break): string => `${b.file}\t${b.op}\t${b.nth}\t${b.code}`

// ── Suites ────────────────────────────────────────────────────────────────────

/** The files of cli/src that `entry` loads through relative imports. */
function reach(root: string, entry: string): Set<string> {
  const seen = new Set<string>()
  const todo = [entry]
  for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
    for (const m of readFileSync(at, 'utf8').replace(/^(?:im|ex)port type [^\n]*$/gm, '').matchAll(/(?:from\s+|import\()'(\.{1,2}\/[^']+)'/g)) {
      const base = resolve(dirname(at), m[1]!)
      const file = [base, `${base}.ts`, join(base, 'index.ts')].find((p) => p.endsWith('.ts') && existsSync(p))
      if (file && !seen.has(file)) {
        seen.add(file)
        todo.push(file)
      }
    }
  }
  return new Set([...seen].map((f) => relative(root, f)))
}

const SHELL: [string, string[], RegExp][] = [
  ['test-plan-guard.sh', [], /src\/(plan|paths)\/|check\/formal/],
  ['test-plan-guard.sh', ['--trailer'], /src\/plan\//],
  ['test-plan-guard.sh', ['--range'], /src\/(plan|paths)\//],
  ['test-plan-merge.sh', [], /src\/plan\//],
  ['test-plan-consumer.sh', [], /src\/installer\/|src\/cli/],
]

function suites(root: string): Suite[] {
  const cli = join(root, 'cli')
  const files = [...new Bun.Glob('tests/{unit,integration}/**/*.test.ts').scanSync(cli)].sort()
  const unit = files.map((f): Suite => {
    const loaded = reach(root, join(cli, f))
    // A test that starts the CLI as a process is run for the modules of its own topic; `zstack-cli check` loads one module at a time.
    const topic = readFileSync(join(cli, f), 'utf8').includes('cli.ts') ? `cli/src/${f.includes('/check/') ? f.slice('tests/unit/'.length, -'.test.ts'.length) : `${f.split('/')[2]}/`}` : '-'
    const always = f.endsWith('unit/cli.test.ts') ? /src\/(cli|commands|help)/ : f.startsWith('tests/integration') ? /src\/(installer|transaction|projection|cli)/ : /^$/
    return { id: f, cmd: ['bun', 'test', f], loads: (s) => loaded.has(s) || s.startsWith(topic) || always.test(s) }
  })
  const shell = SHELL.filter(([s]) => existsSync(join(root, 'scripts/ci', s))).map(
    ([s, args, loads]): Suite => ({ id: [s, ...args].join(' '), cmd: ['bash', `../scripts/ci/${s}`, ...args], loads: (f) => loads.test(f) }),
  )
  return [...unit, ...shell]
}

type Outcome = { failed: string[]; passed: string[]; ended: boolean }

/** Runs one suite in `root`: the tests it reports as failed, and whether it got to its end. */
async function run(root: string, suite: Suite, only?: string): Promise<Outcome> {
  const work = mkdtempSync(join(tmpdir(), 'measure-run-'))
  const xml = join(work, 'junit.xml')
  const unit = suite.cmd[0] === 'bun'
  const cmd = unit ? [...suite.cmd, '--reporter=junit', `--reporter-outfile=${xml}`, ...(only ? ['-t', `^${only.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`] : [])] : suite.cmd
  try {
    const p = Bun.spawn(cmd, { cwd: join(root, 'cli'), stdout: 'pipe', stderr: 'ignore', env: { ...process.env, TMPDIR: work }, timeout: LIMIT_MS, killSignal: 'SIGKILL' })
    const out = await new Response(p.stdout).text()
    const rc = await p.exited
    if (!unit) {
      const failed = [...out.matchAll(/^FAIL: (.*?)(?: \((?:exit \d+, want|output lacks).*)?$/gm)].map((m) => `${suite.id} > ${m[1]}`)
      const passed = [...out.matchAll(/^PASS: (.*)$/gm)].map((m) => `${suite.id} > ${m[1]}`)
      return { failed, passed, ended: rc === 0 || failed.length > 0 }
    }
    const report = existsSync(xml) ? readFileSync(xml, 'utf8') : ''
    const passed: string[] = []
    const failed: string[] = []
    for (const m of report.matchAll(/<testcase name="([^"]*)" classname="([^"]*)"[^>]*?(\/>|>\s*<(failure|skipped))/g)) {
      if (m[4] !== 'skipped') (m[4] === 'failure' ? failed : passed).push(`${suite.id} > ${name(m[2]!, m[1]!)}`)
    }
    return { failed, passed, ended: rc === 0 || failed.length > 0 }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

const unescapeXml = (s: string): string => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]!)
/** `describe test`, the string bun's -t matches; the report names the inner describe first. */
const name = (suite: string, test: string): string => [...unescapeXml(suite).split(' > ').filter((s) => s !== '').reverse(), unescapeXml(test)].join(' ')

// ── Scratch copies ────────────────────────────────────────────────────────────

function sh(cmd: string[], cwd: string): string {
  const r = Bun.spawnSync(cmd, { cwd, stderr: 'pipe' })
  if (r.exitCode !== 0) throw new Error(`${cmd.join(' ')}: ${r.stderr}`)
  return r.stdout.toString()
}

/** A clone of `root` with its uncommitted files, so a test that asks git for the repository still works. */
function copyOf(root: string, dir: string): string {
  const to = join(dir, 'repo')
  sh(['git', 'clone', '-q', '--shared', root, to], dir)
  for (const f of sh(['git', 'ls-files', '-zcodm', '--exclude-standard'], root).split('\0')) {
    if (f === '' || f === 'cli/node_modules') continue
    if (existsSync(join(root, f))) {
      mkdirSync(dirname(join(to, f)), { recursive: true })
      cpSync(join(root, f), join(to, f))
    } else rmSync(join(to, f), { force: true })
  }
  symlinkSync(join(CLI, 'node_modules'), join(to, 'cli/node_modules'))
  return to
}

/** Runs `job` for each item, each worker in a scratch copy of its own. */
async function each<T>(root: string, items: T[], job: (copy: string, item: T) => Promise<void>): Promise<void> {
  const todo = [...items]
  const dir = mkdtempSync(join(tmpdir(), 'measure-tests-'))
  try {
    await Promise.all(
      Array.from({ length: Math.min(Number(process.env.MEASURE_JOBS ?? cpus().length), items.length) }, async (_, i) => {
        mkdirSync(join(dir, String(i)))
        const copy = copyOf(root, join(dir, String(i)))
        for (let item = todo.shift(); item !== undefined; item = todo.shift()) await job(copy, item)
      }),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The breaks of each file as last read, by id: finding them again for every plant costs more than the test run. */
const known = new Map<string, { text: string; breaks: Map<string, string> }>()
function brokenText(b: Break, text: string): string | undefined {
  let held = known.get(b.file)
  if (held?.text !== text) known.set(b.file, (held = { text, breaks: new Map(breaksOf(b.file, text).map((x) => [idOf(x), x.broken])) }))
  return held.breaks.get(idOf(b))
}

async function planted<T>(copy: string, b: Break, job: () => Promise<T>): Promise<T> {
  const path = join(copy, b.file)
  const text = readFileSync(path, 'utf8')
  const broken = brokenText(b, text)
  if (broken === undefined) throw new Error(`no such break any more: ${idOf(b)}; measure again`)
  writeFileSync(path, broken)
  try {
    return await job()
  } finally {
    writeFileSync(path, text)
  }
}

// ── Commands ──────────────────────────────────────────────────────────────────

export type Row = Break & { failed: string[]; stopped: string[] }

/** One row per break: the tests that failed, and the suites that stopped before their end. */
export async function measure(root: string, breaks: Break[], log: (row: Row) => void = () => {}): Promise<Row[]> {
  const all = suites(root)
  const red = new Set<string>()
  await each(root, all.filter((s) => breaks.some((b) => s.loads(b.file))), async (copy, s) => {
    const r = await run(copy, s)
    for (const f of r.failed) red.add(f)
    if (!r.ended) throw new Error(`${s.id} does not run on the clean copy`)
  })
  if (red.size > 0) console.error(`left out, red without a break:\n  ${[...red].join('\n  ')}`)
  const rows: Row[] = []
  await each(root, breaks, async (copy, b) => {
    const row: Row = { file: b.file, op: b.op, nth: b.nth, code: b.code, failed: [], stopped: [] }
    await planted(copy, b, async () => {
      for (const s of all.filter((x) => x.loads(b.file))) {
        const r = await run(copy, s)
        row.failed.push(...r.failed.filter((f) => !red.has(f)))
        if (!r.ended) row.stopped.push(s.id)
      }
    })
    rows.push(row)
    log(row)
  })
  return rows
}

function sources(root: string, match: RegExp): (Break & { broken: string })[] {
  return sh(['git', 'ls-files', 'cli/src/*.ts'], root)
    .split('\n')
    .filter((f) => f !== '' && !f.endsWith('.d.ts') && match.test(f))
    .flatMap((f) => breaksOf(f, readFileSync(join(root, f), 'utf8')))
}

/** `--out FILE [--module REGEX] [--every N]`: the matrix, one JSON row per line as it comes. */
async function matrix(args: string[]): Promise<number> {
  const opt = (flag: string): string | undefined => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
  const out = opt('--out')
  if (!out) return usage()
  const every = Number(opt('--every') ?? 1)
  const breaks = sources(ROOT, new RegExp(opt('--module') ?? '.')).filter((_, i) => i % every === 0)
  let done = 0
  writeFileSync(out, '')
  const rows = await measure(ROOT, breaks, (row) => {
    writeFileSync(out, JSON.stringify(row) + '\n', { flag: 'a' })
    if (++done % 25 === 0) console.error(`${done}/${breaks.length}`)
  })
  console.log(`${rows.length} breaks, ${rows.filter((r) => r.failed.length + r.stopped.length > 0).length} caught`)
  return 0
}

type Covered = Break & { deleted: string; by: string }

const suiteOf = (test: string): string => test.slice(0, test.indexOf(' > '))
const titleOf = (test: string): string => test.slice(test.indexOf(' > ') + 3)

/** Every problem of the record: a deleted test that still runs, a covering test that is gone or red, or one that misses a break. */
export async function uncovered(root: string, rows: Covered[]): Promise<string[]> {
  const problems: string[] = []
  const all = new Map(suites(root).map((s) => [s.id, s]))
  const passed = new Set<string>()
  await each(root, [...new Set(rows.flatMap((r) => [suiteOf(r.deleted), suiteOf(r.by)]))].filter((id) => all.has(id)), async (copy, id) => {
    for (const t of (await run(copy, all.get(id)!)).passed) passed.add(t)
  })
  for (const d of new Set(rows.map((r) => r.deleted))) {
    // A script outside the measurement is not run: its text must not name the case.
    const script = join(root, 'scripts/ci', suiteOf(d))
    if (passed.has(d) || (!all.has(suiteOf(d)) && existsSync(script) && readFileSync(script, 'utf8').includes(titleOf(d)))) problems.push(`${d}: recorded as deleted, and it still runs`)
  }
  for (const b of new Set(rows.map((r) => r.by))) if (!passed.has(b)) problems.push(`${b}: covers a deleted test, and does not pass`)
  const jobs = new Map(rows.map((r) => [`${idOf(r)}\t${r.by}`, r]))
  await each(root, [...jobs.values()].filter((r) => passed.has(r.by)), async (copy, r) => {
    try {
      const got = await planted(copy, r, () => run(copy, all.get(suiteOf(r.by))!, titleOf(r.by)))
      if (!got.failed.includes(r.by)) problems.push(`${r.by}: does not catch ${idOf(r)}`)
    } catch (error) {
      problems.push(String((error as Error).message))
    }
  })
  return problems
}

/**
 * The record. `<number>\t<deleted test>` names a deleted test; `<numbers>\t<covering test>\t<break>` says that the
 * covering test catches a break those deleted tests caught.
 */
function record(): Covered[] {
  const deleted = new Map<string, string>()
  const rows: Covered[] = []
  for (const line of readFileSync(RECORD, 'utf8').split('\n')) {
    if (line === '' || line.startsWith('#')) continue
    const [ids, by, file, op, nth, code] = line.split('\t') as [string, string, ...(string | undefined)[]]
    if (file === undefined) {
      if (deleted.has(ids)) throw new Error(`number ${ids} names two deleted tests`)
      deleted.set(ids, by)
    }
    else for (const id of ids.split(',')) rows.push({ deleted: deleted.get(id) ?? '', by, file, op: op!, nth: Number(nth), code: code! })
  }
  for (const d of deleted.values()) if (!rows.some((r) => r.deleted === d)) throw new Error(`${d}: no row names a test that covers it`)
  if (rows.some((r) => r.deleted === '')) throw new Error('a row names a deleted test that is not listed')
  return rows
}

async function covered(): Promise<number> {
  const rows = record()
  const problems = await uncovered(ROOT, rows)
  for (const p of problems) console.log(`FAIL  ${p}`)
  if (problems.length === 0) console.log(`PASS  ${new Set(rows.map((r) => r.deleted)).size} deleted tests: another test catches each of the ${new Set(rows.map(idOf)).size} breaks they caught`)
  return problems.length === 0 && rows.length > 0 ? 0 : 1
}

/** A small tree of its own: one module, a test that checks it and one that does not. */
async function selfTest(): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'measure-self-'))
  let bad = 0
  const expect = (what: string, ok: boolean, got: unknown): void => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${ok ? '' : `: ${JSON.stringify(got)}`}`)
    if (!ok) bad = 1
  }
  const file = 'cli/src/demo/sign.ts'
  const t = (title: string): string => `tests/unit/demo/sign.test.ts > sign ${title}`
  try {
    for (const d of ['cli/src/demo', 'cli/tests/unit/demo']) mkdirSync(join(dir, d), { recursive: true })
    writeFileSync(join(dir, file), "export function sign(n: number): string {\n  if (n < 0) return 'minus'\n  return 'plus'\n}\n")
    const tests = (extra: string): void =>
      writeFileSync(
        join(dir, 'cli/tests/unit/demo/sign.test.ts'),
        `import { describe, expect, test } from 'bun:test'\nimport { sign } from '../../../src/demo/sign'\ndescribe('sign', () => {\n  describe('nested', () => { test('minus', () => expect(sign(-3)).toBe('minus')) })\n  test('minus', () => expect(sign(-1)).toBe('minus'))\n  test('plus & more', () => expect(sign(1)).toBe('plus'))\n  test('blind', () => expect(typeof sign(1)).toBe('string'))\n${extra}})\n`,
      )
    tests("  test('minus again', () => expect(sign(-2)).toBe('minus'))\n")
    sh(['git', 'init', '-q', '-b', 'master'], dir)
    sh(['git', 'add', '-A'], dir)
    sh(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'demo'], dir)

    const breaks = sources(dir, /./)
    const rows = await measure(dir, breaks)
    const by = (op: string): string[] => rows.find((r) => r.op === op)?.failed.sort() ?? []
    expect('an if that never holds fails the three tests that need it', by('never').join() === [t('minus'), t('minus again'), t('nested minus')].join(), rows)
    expect('an if that always holds fails the third', by('always').join() === t('plus & more'), rows)
    expect('a test that checks nothing catches nothing', !rows.some((r) => r.failed.includes(t('blind'))), rows)

    const never = breaks.find((b) => b.op === 'never')!
    const row = (over: Partial<Covered>): Covered => ({ ...never, deleted: t('minus again'), by: t('minus'), ...over })
    const says = async (what: string, rec: Covered, text: string): Promise<void> => {
      const got = await uncovered(dir, [rec])
      expect(what, text === '' ? got.length === 0 : got.length === 1 && got[0]!.includes(text), got)
    }
    await says('refused: the deleted test still runs', row({}), 'it still runs')
    tests('')
    await says('accepted: a deleted test whose break another test catches', row({}), '')
    await says('accepted: the other test is in a nested describe', row({ by: t('nested minus') }), '')
    await says('refused: the other test does not catch the break', row({ by: t('blind') }), 'does not catch')
    await says('refused: the other test does not exist', row({ by: t('gone') }), 'does not pass')
    await says('refused: the broken line is gone', row({ code: 'if (n < 1) return' }), 'no such break any more')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return bad
}

function usage(): number {
  console.error('usage: bash scripts/ci/measure-tests.sh --self-test | --covered | --out FILE [--module REGEX] [--every N]')
  return 2
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  process.exit(await (args[0] === '--self-test' ? selfTest() : args[0] === '--covered' ? covered() : matrix(args)))
}
