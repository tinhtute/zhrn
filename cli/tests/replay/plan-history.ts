// Replays every past plan commit and plan file of this repository through the plan code of the
// pinned baseline and through the plan code of this checkout, and compares the answers (PR 1b, R1).
//
//   bun tests/replay/plan-history.ts               compare; exit 0 only when nothing unlisted differs
//   bun tests/replay/plan-history.ts --src <dir>   judge the cli/src and models.json under <dir> instead
//   bun tests/replay/plan-history.ts --forward     the pinned baseline must refuse every plan in the new form
//   bun tests/replay/plan-history.ts --self-test   plant breaks in scratch copies; each must be caught
//
// Not a "bun test" file: it needs full history, which most CI jobs do not check out. The baseline is
// unpacked from git, so no answer is stored. Commits run through zstack-cli plan guard --range --no-proofs,
// with a runProof that throws. Each distinct plan file runs through parse + serialise, next, status
// and migrate. Allowed differences: plan-history.expected.tsv, which explains its own columns.
// --forward gives every past plan with a block a run contract, answers or no phases yet, and asks the
// baseline: an older zstack-cli that read such a plan as a block-less one would let it pass (PR 3b, R8).
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const BASELINE = 'c06c047033dbd905b2dca7a28e037e1fd01d5332'
/** Counted at BASELINE: 360 non-merge commits plus 55 first-parent merges that touch .monows/plans. */
const COMMITS = 415
/** Distinct plan files (blobs) those commits wrote. */
const BLOBS = 386
/** Every 40th commit is replayed again with its base written sha^1, which only the git fallback of gitread.ts reads. */
const FALLBACK_STEP = 40
const BUDGET_S = 240
const EXPECTED = join(import.meta.dir, 'plan-history.expected.tsv')
const PLAN_PATH = /^\.monows\/plans\/(?:active|completed)\/([^/]+)\.md$/

const SURFACES = ['guard', 'block', 'next', 'status', 'migrate'] as const
type Surface = (typeof SURFACES)[number]

interface Answer {
  rc: number
  text: string
}
interface Item {
  id: string
  surface: Surface
  /** Slugs of the plans the item touches. */
  slugs: string[]
  /** Some plan the item adds or edits has no block at the baseline. */
  absent: boolean
}
interface Difference extends Item {
  old: Answer
  now: Answer
}
interface Allowed {
  name: string
  surface: Surface
  predicate: string
  rc: number
  line: string
  lost: string
  count: number
}

// The shape both versions must offer. A missing export stops the replay with a message.
interface Context {
  cwd: string
  env: Record<string, string | undefined>
  stdout(text: string): void
  stderr(text: string): void
}
interface GitResult {
  code: number
  stdout: string
}
interface Deps {
  git(args: string[], input?: string): GitResult
  runProof(command: string): never
}
interface PlanCode {
  runGuard(args: string[], ctx: Context, deps: Deps): Promise<number>
  defaultGuardDeps(ctx: Context): Deps
  runVerb(verb: string, args: string[], ctx: Context): Promise<number>
  parseBlock(text: string): { ok: true; block: unknown; end: number } | { ok: false; reason: string; line: number; field: string; rule: string }
  serializeBlock(block: unknown): string
}

function fail(message: string): never {
  process.stderr.write('plan-history: ' + message + '\n')
  process.exit(1)
}

// A hook's GIT_* and the caller's ZHRN_* must not steer either version.
const env: Record<string, string> = {}
for (const [key, value] of Object.entries(process.env)) if (value !== undefined && !/^(GIT_|ZHRN_)/.test(key)) env[key] = value
Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C', TZ: 'UTC' })

function git(args: string[], input?: string): Buffer {
  const result = spawnSync('git', args, { cwd: import.meta.dir, env, input, maxBuffer: 1 << 28 })
  if (result.status !== 0) fail('git ' + args.slice(0, 3).join(' ') + ' failed: ' + String(result.stderr).trim())
  return result.stdout
}

const root = git(['rev-parse', '--show-toplevel']).toString().trim()
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'zhrn-plan-history.')))
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }))

function unpackBaseline(): string {
  const dir = join(scratch, 'baseline')
  mkdirSync(dir)
  const tar = git(['-C', root, 'archive', BASELINE, 'cli/src', 'models.json'])
  const result = spawnSync('tar', ['-xf', '-', '-C', dir], { input: tar })
  if (result.status !== 0) fail('tar failed: ' + String(result.stderr))
  return dir
}

async function load(dir: string): Promise<PlanCode> {
  const plan = join(dir, 'cli/src/plan')
  const code = { ...(await import(join(plan, 'block.ts'))), ...(await import(join(plan, 'verbs.ts'))), ...(await import(join(plan, 'guard.ts'))) } as Record<string, unknown>
  for (const name of ['runGuard', 'defaultGuardDeps', 'runVerb', 'parseBlock', 'serializeBlock']) {
    if (typeof code[name] !== 'function') fail(plan + ' no longer exports ' + name + '; the replay calls it')
  }
  return code as unknown as PlanCode
}

// ── Corpus ──────────────────────────────────────────────────────────────────

interface Commit {
  sha: string
  parent: string
  slugs: string[]
  blobs: string[]
}
interface Corpus {
  commits: Commit[]
  blobs: Map<string, { slug: string; text: Buffer }>
}

function readCorpus(): Corpus {
  if (git(['rev-parse', '--is-shallow-repository']).toString().trim() !== 'false') fail('needs full history; this checkout is shallow (git fetch --unshallow)')
  const log = (kind: string[]): string => git(['-C', root, 'log', '--format=commit %H %P', '--raw', '--no-abbrev', '--no-renames', ...kind, BASELINE, '--', '.monows/plans']).toString()
  const commits: Commit[] = []
  const slugOf = new Map<string, string>()
  for (const line of (log(['--no-merges']) + '\n' + log(['--merges', '--first-parent', '-m'])).split('\n')) {
    if (line.startsWith('commit ')) commits.push({ sha: line.slice(7, 47), parent: line.slice(48, 88), slugs: [], blobs: [] })
    const raw = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*\t(.+)$/.exec(line)
    const slug = PLAN_PATH.exec(raw?.[2] ?? '')?.[1]
    const commit = commits.at(-1)
    if (raw?.[1] === undefined || slug === undefined || commit === undefined) continue
    commit.slugs.push(slug)
    if (/^0+$/.test(raw[1])) continue
    commit.blobs.push(raw[1])
    slugOf.set(raw[1], slug)
  }
  // cat-file --batch: "<oid> blob <size>\n<bytes>\n" per object.
  const blobs: Corpus['blobs'] = new Map()
  const batch = git(['-C', root, 'cat-file', '--batch'], [...slugOf.keys()].join('\n') + '\n')
  let at = 0
  for (const [oid, slug] of slugOf) {
    const eol = batch.indexOf(10, at)
    const head = batch.subarray(at, eol).toString().split(' ')
    if (head[0] !== oid || head[1] !== 'blob') fail('cannot read plan blob ' + oid)
    const size = Number(head[2])
    blobs.set(oid, { slug, text: Buffer.from(batch.subarray(eol + 1, eol + 1 + size)) })
    at = eol + 1 + size + 1
  }
  if (commits.length !== COMMITS || blobs.size !== BLOBS) {
    fail('the corpus at ' + BASELINE.slice(0, 8) + ' holds ' + commits.length + ' commits and ' + blobs.size + ' plan files; ' + COMMITS + ' and ' + BLOBS + ' expected')
  }
  return { commits, blobs }
}

// ── Answers ─────────────────────────────────────────────────────────────────

const viaFallback = (commits: Commit[]): Commit[] => commits.filter((_, i) => i % FALLBACK_STEP === 0)

// Both versions ask git the same questions about immutable commits, so one answer serves both.
const gitAnswers = new Map<string, GitResult>()

async function capture(cwd: string, run: (ctx: Context) => Promise<number>): Promise<Answer> {
  let text = ''
  const say = (part: string): void => void (text += part)
  const rc = await run({ cwd, env, stdout: say, stderr: say })
  return { rc, text }
}

/** Parse and serialise; a throw is an answer too, so a broken version is reported, not crashed on. */
function roundTrip(code: PlanCode, text: string): Answer {
  try {
    const parsed = code.parseBlock(text)
    if (parsed.ok) return { rc: 0, text: 'end ' + parsed.end + '\n' + code.serializeBlock(parsed.block) }
    return { rc: 1, text: [parsed.reason, parsed.line, parsed.field, parsed.rule].join(' ') + '\n' }
  } catch (error) {
    return { rc: 3, text: 'threw ' + (error instanceof Error ? error.message : String(error)) + '\n' }
  }
}

async function answers(code: PlanCode, corpus: Corpus, only?: Surface): Promise<Map<string, Answer>> {
  const out = new Map<string, Answer>()
  const base: Context = { cwd: root, env, stdout() {}, stderr() {} }
  const real = code.defaultGuardDeps(base)
  const deps: Deps = {
    ...real,
    git(args, input) {
      const key = JSON.stringify([args, input])
      let hit = gitAnswers.get(key)
      if (hit === undefined) gitAnswers.set(key, (hit = real.git(args, input)))
      return hit
    },
    runProof(command) {
      throw new Error('the replay runs no proof: ' + command)
    },
  }
  // Full ids, not sha^1: the object reader spawns git for every read of a revision it does not parse itself.
  const guard = async (id: string, base: string, sha: string): Promise<void> => {
    out.set(id, await capture(root, (ctx) => code.runGuard(['--range', base + '..' + sha, '--no-proofs'], ctx, deps)))
  }
  if (only === undefined || only === 'guard') {
    for (const { sha, parent } of corpus.commits) await guard('guard ' + sha, parent, sha)
    for (const { sha } of viaFallback(corpus.commits)) await guard('guard ' + sha + '^1', sha + '^1', sha)
  }
  if (only === 'guard') return out
  // next, status and migrate read a file: a throwaway repository holds one plan at a time.
  const repo = mkdtempSync(join(scratch, 'repo.'))
  const active = join(repo, '.monows/plans/active')
  mkdirSync(join(repo, '.git'))
  mkdirSync(active, { recursive: true })
  for (const [oid, { slug, text }] of corpus.blobs) {
    out.set('block ' + oid, roundTrip(code, text.toString('latin1')))
    const path = join(active, slug + '.md')
    writeFileSync(path, text)
    for (const verb of ['next', 'status', 'migrate'] as const) {
      const got = await capture(repo, (ctx) => code.runVerb(verb, [], ctx))
      const after = readFileSync(path)
      // The file is part of the answer: a reader or a refused migrate leaves it, migrate puts a block on top.
      const kept = after.length >= text.length && after.subarray(after.length - text.length).equals(text)
      got.text += kept ? after.subarray(0, after.length - text.length).toString('latin1') : 'the plan body changed\n'
      out.set(verb + ' ' + oid, got)
      writeFileSync(path, text)
    }
    rmSync(path)
    const left = readdirSync(active)
    if (left.length > 0) fail('a verb left ' + left.join(', ') + ' beside plan ' + slug)
  }
  return out
}

function items(corpus: Corpus, old: Map<string, Answer>): Item[] {
  const absent = (oid: string): boolean => old.get('block ' + oid)?.text.startsWith('absent ') === true
  const guard = (c: Commit, form: string): Item => ({ id: 'guard ' + c.sha + form, surface: 'guard', slugs: c.slugs, absent: c.blobs.some(absent) })
  const list = [...corpus.commits.map((c) => guard(c, '')), ...viaFallback(corpus.commits).map((c) => guard(c, '^1'))]
  for (const [oid, { slug }] of corpus.blobs) {
    for (const surface of SURFACES) if (surface !== 'guard') list.push({ id: surface + ' ' + oid, surface, slugs: [slug], absent: absent(oid) })
  }
  return list
}

function compare(list: Item[], old: Map<string, Answer>, now: Map<string, Answer>): Difference[] {
  const out: Difference[] = []
  for (const item of list) {
    const a = old.get(item.id)
    const b = now.get(item.id)
    if (a === undefined || b === undefined) fail('no answer for ' + item.id)
    if (a.rc !== b.rc || a.text !== b.text) out.push({ ...item, old: a, now: b })
  }
  return out
}

// ── Allowed differences ─────────────────────────────────────────────────────

const PREDICATES: Record<string, (d: Difference) => boolean> = {
  any: () => true,
  absent: (d) => d.absent,
  block: (d) => !d.absent,
  longer: (d) => !d.absent && longer(d.old.text, d.now.text),
}

/** The old next line, with more phases that can run now listed after its one phase; the command is the same. */
function longer(before: string, after: string): boolean {
  const [was = '', next = ''] = before.split('; next: ')
  const [now = '', ...rest] = after.split('; next: ')
  return rest.length === 1 && rest[0] === next && now.startsWith(was + ', ') && now.split(', ').every((word) => /^([a-z0-9-]+ (open|changes|stale|lane)|\+\d+ more)$/.test(word))
}

function parseAllowed(text: string): Allowed[] {
  const out: Allowed[] = []
  for (const [i, line] of text.split('\n').entries()) {
    if (line === '' || line.startsWith('#')) continue
    const bad = (why: string): never => fail('plan-history.expected.tsv line ' + (i + 1) + ': ' + why)
    const cells = line.split('\t')
    const [name = '', surface = '', predicate = '', rc = '', template = '', lost = '', count = '', reason = ''] = cells
    if (cells.length !== 8) bad('needs 8 columns, has ' + cells.length)
    if (!(SURFACES as readonly string[]).includes(surface)) bad('unknown surface ' + surface)
    if (PREDICATES[predicate] === undefined) bad('unknown predicate ' + predicate)
    if (!/^[0-3]$/.test(rc)) bad('rc must be 0 to 3')
    if (template !== '-' && template.replace(/<slug>|<\*>/g, '').trim().length < 8) bad('the answer must spell out its fixed words')
    if (template === '-' && lost !== 'any') bad('an answer of - only loses lines, so lost must be any')
    if (lost !== 'none' && lost !== 'any') bad('lost must be none or any')
    if (!/^[1-9]\d*$/.test(count)) bad('count must be a positive number')
    if (reason.trim() === '' || name === '') bad('needs a class and a reason')
    out.push({ name, surface: surface as Surface, predicate, rc: Number(rc), line: template, lost, count: Number(count) })
  }
  return out
}

function matches(d: Difference, a: Allowed): boolean {
  if (d.surface !== a.surface || d.now.rc !== a.rc || PREDICATES[a.predicate]?.(d) !== true) return false
  const literal = (s: string): string => s.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  const slug = '(?:' + d.slugs.map(literal).join('|') + ')'
  const line = new RegExp('^' + a.line.split(/(<slug>|<\*>)/).map((p) => (p === '<slug>' ? slug : p === '<*>' ? '.+?' : literal(p))).join('') + '$')
  const before = d.old.text.split('\n')
  const after = d.now.text.split('\n')
  const added = after.filter((l) => !before.includes(l))
  if (a.line === '-' ? added.length > 0 : added.length === 0 || !added.every((l) => line.test(l))) return false
  return a.lost === 'any' || before.every((l) => after.includes(l))
}

/** What keeps the differences from being exactly the allowed ones. */
function judge(differences: Difference[], allowed: Allowed[]): string[] {
  const problems: string[] = []
  const used = allowed.map(() => 0)
  for (const d of differences) {
    const i = allowed.findIndex((a) => matches(d, a))
    if (i !== -1) used[i] = (used[i] ?? 0) + 1
    else problems.push('unlisted difference: ' + d.id + ' (' + d.slugs.join(', ') + ')\n  - rc=' + d.old.rc + ' ' + d.old.text.trimEnd().replaceAll('\n', '\n    ') + '\n  + rc=' + d.now.rc + ' ' + d.now.text.trimEnd().replaceAll('\n', '\n    '))
  }
  allowed.forEach((a, i) => {
    if (used[i] === 0) problems.push('unused class: ' + a.name + ' (' + a.surface + ') matches no difference')
    else if (used[i] !== a.count) problems.push('wrong count: ' + a.name + ' (' + a.surface + ') lists ' + a.count + ', found ' + used[i])
  })
  return problems
}

// ── The new form, read by the baseline ──────────────────────────────────────

interface AnyBlock {
  contract: unknown
  phases: { name: string }[]
  records: { kind: string }[]
}
const HASH = '0123456789ab'
const said = (ask: string, by: string): { kind: string } => Object.assign({ kind: 'a' }, { ask, seq: 1, answer: 'yes', by, sha: BASELINE, contractHash: HASH })
const CONTRACT = { until: 'live', decides: 'owner', accepts: 'client' }
/** What the new form adds, each alone where it can stand alone. */
const FORMS: Record<string, (b: AnyBlock) => AnyBlock> = {
  draft: (b) => ({ ...b, contract: null, phases: [], records: [] }),
  contract: (b) => ({ ...b, contract: CONTRACT }),
  locked: (b) => ({ ...b, contract: CONTRACT, phases: [], records: [said('goal', 'agent')] }),
  answers: (b) => ({ ...b, contract: CONTRACT, records: [said('goal', 'owner'), said('deploy', 'owner'), said('accept', 'client'), said('live', 'agent'), ...b.records] }),
}

/** Every plan with a block, in each form of the new grammar, by slug. */
function newForms(code: PlanCode, corpus: Corpus): Map<string, string> {
  const out = new Map<string, string>()
  for (const [oid, { text }] of corpus.blobs) {
    const plan = text.toString('latin1')
    const parsed = code.parseBlock(plan)
    if (!parsed.ok) continue
    for (const [form, make] of Object.entries(FORMS)) out.set(form + '-' + oid.slice(0, 12), code.serializeBlock(make(parsed.block as AnyBlock)) + plan.slice(parsed.end))
  }
  return out
}

/** The plans that code does not refuse on every path: parse, next, status and a guarded commit of all of them. */
async function notRefused(code: PlanCode, plans: Map<string, string>): Promise<string[]> {
  const problems: string[] = []
  const repo = mkdtempSync(join(scratch, 'forward.'))
  const active = join(repo, '.monows/plans/active')
  mkdirSync(active, { recursive: true })
  const run = (...args: string[]): void => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, env })
    if (r.status !== 0) fail('git ' + args[0] + ' failed: ' + String(r.stderr))
  }
  run('init', '-q')
  run('commit', '-q', '--allow-empty', '-m', 'base')
  for (const [slug, text] of plans) writeFileSync(join(active, slug + '.md'), text, 'latin1')
  run('add', '-A')
  run('commit', '-q', '-m', 'plans')
  const guarded = await capture(repo, (ctx) => code.runGuard(['--range', 'HEAD~1..HEAD', '--no-proofs'], ctx, code.defaultGuardDeps(ctx)))
  for (const [slug, text] of plans) {
    const parsed = code.parseBlock(text)
    if (parsed.ok || parsed.reason !== 'malformed') problems.push(slug + ': parsed as ' + (parsed.ok ? 'a block' : parsed.reason))
    if (guarded.rc !== 1 || !guarded.text.includes('refused: ' + slug + ' ')) problems.push(slug + ': the guard lets it pass')
    for (const verb of ['next', 'status']) {
      const got = await capture(repo, (ctx) => code.runVerb(verb, ['--plan', slug], ctx))
      if (got.rc !== 1 || !got.text.startsWith('refused: ')) problems.push(slug + ': ' + verb + ' exits ' + got.rc)
    }
  }
  return problems
}

async function forward(corpus: Corpus, old: PlanCode, now: PlanCode): Promise<boolean> {
  const plans = newForms(now, corpus)
  if (plans.size === 0) fail('--forward: no past plan has a block')
  // This checkout reads each of them, so the baseline refuses the form and not a broken file.
  const broken = [...plans].filter(([, text]) => !now.parseBlock(text).ok).map(([slug]) => slug + ': this checkout does not read it')
  const problems = [...broken, ...(await notRefused(old, plans))]
  for (const p of problems.slice(0, 20)) process.stdout.write(p + '\n')
  process.stdout.write(plans.size + ' plans in the new form (' + Object.keys(FORMS).join(', ') + '): ' + problems.length + ' problems at ' + BASELINE.slice(0, 8) + '\n')
  return problems.length === 0
}

// ── Self-test ───────────────────────────────────────────────────────────────

interface Break {
  name: string
  file: string
  from: string
  to: string
  surface: Surface
}
// Planted in a copy of the baseline, whose text never moves, so the anchors hold on every branch.
const BREAKS: Break[] = [
  {
    name: 'a removed Validation entry passes',
    file: 'cli/src/plan/guard.ts',
    from: "if (!have.has(entry)) refusals.push({ field: 'Validation'",
    to: "if (false) refusals.push({ field: 'Validation'",
    surface: 'guard',
  },
  {
    name: 'a judged sha outside the range passes',
    file: 'cli/src/plan/guard.ts',
    from: "lower + '..' + upper]).stdout).includes(own)",
    to: "lower + '..' + upper]).stdout).includes(own) || true",
    surface: 'guard',
  },
  {
    name: 'the git fallback of the object reader finds no file',
    file: 'cli/src/plan/gitread.ts',
    from: "return r !== null && r.type === 'blob' ? r.data : null",
    to: 'return null',
    surface: 'guard',
  },
  {
    name: 'a serialised block drops its after lines',
    file: 'cli/src/plan/block.ts',
    from: "if (phase.after.length > 0) lines.push(",
    to: "if (phase.after.length > 9) lines.push(",
    surface: 'block',
  },
  {
    name: 'next names the last open phase, not the first ready one',
    file: 'cli/src/plan/verbs.ts',
    from: '?? (open[0] as Phase)\n  const name = ready.name',
    to: '?? (open[0] as Phase)\n  const name = (open.at(-1) ?? ready).name',
    surface: 'next',
  },
  {
    name: 'status calls every phase open',
    file: 'cli/src/plan/verbs.ts',
    from: "const state = isDone(block, ph.name) ? 'done'",
    to: "const state = isDone(block, ph.name) ? 'open'",
    surface: 'status',
  },
  {
    name: 'migrate forgets the baseline exit code',
    file: 'cli/src/plan/migrate.ts',
    from: 'find((line) => line.rc !== 0)?.rc ?? 0 }',
    to: 'find((line) => line.rc !== 0)?.rc ?? 9 }',
    surface: 'migrate',
  },
]

async function selfTest(corpus: Corpus, baseline: string, old: Map<string, Answer>): Promise<boolean> {
  const all = items(corpus, old)
  let ok = true
  const check = (name: string, good: boolean, detail: string): void => {
    process.stdout.write((good ? 'PASS ' : 'FAIL ') + name + ': ' + detail + '\n')
    if (!good) ok = false
  }
  let sample: Difference[] = []
  for (const [i, b] of BREAKS.entries()) {
    const dir = join(scratch, 'break' + i)
    cpSync(baseline, dir, { recursive: true })
    const path = join(dir, b.file)
    const text = readFileSync(path, 'utf8')
    if (text.split(b.from).length !== 2) fail('self-test: the anchor of "' + b.name + '" is not in ' + b.file + ' exactly once')
    writeFileSync(path, text.replace(b.from, () => b.to))
    // The guard runs over commits, the rest over plan files; a break is judged on its own half.
    const list = all.filter((item) => (item.surface === 'guard') === (b.surface === 'guard'))
    const found = compare(list, old, await answers(await load(dir), corpus, b.surface))
    const on = found.filter((d) => d.surface === b.surface)
    check('refused, ' + b.name, on.length > 0 && judge(found, []).length === found.length, on.length + ' ' + b.surface + ' answers differ, e.g. ' + (on[0]?.id ?? 'none'))
    if (b.surface === 'next') sample = on
  }
  // The list of allowed differences, tried on the planted next break.
  const row = (count: number): Allowed => ({ name: 'demo', surface: 'next', predicate: 'block', rc: 0, line: '<*> <*>; next: zhrn plan gate <*>', lost: 'any', count })
  check('accepted, a listed difference', sample.length > 0 && judge(sample, [row(sample.length)]).length === 0, sample.length + ' differences, all listed')
  check('refused, a wrong count', judge(sample, [row(sample.length + 1)]).join().startsWith('wrong count'), 'count one too high')
  check('refused, an unused class', judge([], [row(1)]).join().startsWith('unused class'), 'class without a difference')
  const line = (before: string, after: string): boolean => longer(before + '; next: x\n', after + '; next: x\n')
  check('refused, a next line that is not the old one made longer', line('a open', 'a open, b stale, +2 more') && !line('a open', 'b open, a open') && !line('a open', 'a open, b BLOCKED') && !longer('a open; next: x\n', 'a open, b open; next: y\n'), 'order, state and command')
  // --forward on plans the baseline reads: each must be reported.
  const known = new Map([...corpus.blobs].filter(([oid]) => old.get('block ' + oid)?.rc === 0).slice(0, 3).map(([oid, { text }]) => [oid.slice(0, 12), text.toString('latin1')]))
  const passing = await notRefused(await load(baseline), known)
  check('refused, a plan the baseline still reads', known.size === 3 && [...known.keys()].every((slug) => passing.some((p) => p === slug + ': parsed as a block') && passing.some((p) => p === slug + ': next exits 0')), passing.length + ' problems, e.g. ' + (passing[0] ?? 'none'))
  check('refused, another answer', judge(sample, [{ ...row(sample.length), line: 'some other answer' }]).length === sample.length + 1, 'every difference stays unlisted')
  return ok
}

// ── Main ────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2)
const selfTesting = argv.length === 1 && argv[0] === '--self-test'
const forwarding = argv.length === 1 && argv[0] === '--forward'
if (argv.length > 0 && !selfTesting && !forwarding && !(argv.length === 2 && argv[0] === '--src')) {
  process.stderr.write('usage: bun tests/replay/plan-history.ts [--forward | --self-test | --src <dir>]\n')
  process.exit(2)
}
const started = performance.now()
const corpus = readCorpus()
const baseline = unpackBaseline()
let ok: boolean
if (forwarding) ok = await forward(corpus, await load(baseline), await load(root))
else if (selfTesting) ok = await selfTest(corpus, baseline, await answers(await load(baseline), corpus))
else {
  const old = await answers(await load(baseline), corpus)
  // Translate only command suggestions from the pinned CLI. Keep saved proof text verbatim.
  for (const [key, answer] of old) {
    if (key.startsWith('block ')) continue
    const text = answer.text.replaceAll(/(; next: |the owner runs )zhrn plan /g, '$1zstack-cli plan ')
    old.set(key, { ...answer, text })
  }
  const src = argv[1] === undefined ? root : resolve(argv[1])
  const allowed = parseAllowed(readFileSync(EXPECTED, 'utf8'))
  const differences = compare(items(corpus, old), old, await answers(await load(src), corpus))
  const problems = judge(differences, allowed)
  for (const p of problems.slice(0, 20)) process.stdout.write(p + '\n')
  if (problems.length > 20) process.stdout.write('... and ' + (problems.length - 20) + ' more\n')
  process.stdout.write(corpus.commits.length + ' commits, ' + corpus.blobs.size + ' plan files against ' + BASELINE.slice(0, 8) + ': ' + differences.length + ' differences, ' + problems.length + ' problems\n')
  ok = problems.length === 0
}
const seconds = (performance.now() - started) / 1000
process.stdout.write('time: ' + seconds.toFixed(1) + 's (budget ' + BUDGET_S + 's)\n')
if (seconds > BUDGET_S) {
  process.stdout.write('FAIL: over the time budget\n')
  ok = false
}
process.exit(ok ? 0 : 1)
