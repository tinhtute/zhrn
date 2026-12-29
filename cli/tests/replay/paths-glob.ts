// Differential: globMatches of the real cli/src/paths/index.ts against the bash port that still
// matched extended globs, read from git at BASE. Not a "bun test" or a pilot file: it needs the full
// git history. Run: (cd cli && bun tests/replay/paths-glob.ts [seed] [pairs]).
// Exit 0 only when every pair on which BASE enters its extended glob code is refused whatever the
// path, every other pair that is not refused gets BASE's answer or error, and each mutant differs.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as current from '../../src/paths/index'
import { mutant } from '../formal/_lib/mutant'
import { CLI, type Mutation } from '../formal/_lib/source'

const BASE = 'c06c047033dbd905b2dca7a28e037e1fd01d5332'
const seed = Number(process.argv[2] ?? 1)
const pairs = Number(process.argv[3] ?? 50_000)
type Match = (glob: string, path: string) => boolean

function git(...args: string[]): string {
  const r = spawnSync('git', args, { cwd: join(CLI, '..'), encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0 && !(args[0] === 'grep' && r.status === 1)) throw new Error(`git ${args[0]}: ${r.stderr}`)
  return r.stdout
}

const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-glob-base-'))
const EXTMATCH = /private extmatch\([^\n]*\{\n/
const base = git('show', `${BASE}:cli/src/paths/index.ts`)
if (!EXTMATCH.test(base)) throw new Error('BASE has no extmatch to watch')
writeFileSync(join(dir, 'index.ts'), `export const seen = { extmatch: false }\n${base.replace(EXTMATCH, (line) => `${line}seen.extmatch = true\n`)}`)
const { globMatches: old, seen: entered } = (await import(join(dir, 'index.ts'))) as { globMatches: Match; seen: { extmatch: boolean } }
rmSync(dir, { recursive: true, force: true })

/** The answer, or the text of the refusal. */
function ask(match: Match, glob: string, path: string): string {
  try {
    return String(match(glob, path))
  } catch (e) {
    return String(e)
  }
}

const EXTENDED = /uses the extended glob "[!@?+*]\(", which zstack-cli does not support; list each path as its own glob$/
const REFUSED = 'refused as an extended glob'
/** The answer for a path, or REFUSED when even the empty path is refused as an extended glob. */
const verdict = (match: Match, glob: string, path: string): string => (EXTENDED.test(ask(match, glob, '')) ? REFUSED : ask(match, glob, path))

// mulberry32
let state = seed | 0
const rnd = (n: number): number => {
  state = (state + 0x6d2b79f5) | 0
  let t = Math.imul(state ^ (state >>> 15), 1 | state)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n)
}
const GLOB = [
  ...'aAbz0/.:$|{^!@+()\\\\--é😀\n\0***??[[[]]]',
  '[!', '[^', 'a-z', '[[:alnum:]]', '[:alpha:]', '[:punct:]', '[:graph:]', '[:space:]', '[.-.]', '[.a.]', '[.zz.]', '[.].]', '[=a=]', '[:', '[.', '[=', ':]', '.]', '=]',
  // A range whose end is "[" or a sub-bracket, and the openers.
  '+-[', 'a-\\[', 'X-[:alpha:]', 'A-[:digit:]', '+-[.a.]', '+-[.zz.]', '+-[=a=]', '[X-[:alpha:]', '[+-[:digit:]', '[+-[.].]', '[!+-[=a=]', '!(', '@(', '?(', '+(', '*(', '@(a|b)',
]
const PATH = [...'aAbzYX0/.:$^!@()[]\\-é€😀\n\0 ', '\u{feff}', 'alpha:]']
const pick = (from: string[]): string => from[rnd(from.length)] as string
const text = (from: string[], max: number): string => Array.from({ length: rnd(max) }, () => pick(from)).join('')
/** One fragment many times over, now and then followed by an opener. */
const run = (): string => text(GLOB, 3) + pick(GLOB).repeat(rnd(rnd(50) === 0 ? 1500 : 60)) + text(GLOB, 4)

/** A path the glob is likely to match, or any path. */
function pathFor(glob: string): string {
  if (rnd(5) === 0) return text(PATH, 7)
  const path = glob
    .replace(/\[[!^]?\]?(?:\[[.:][^\]]*[.:]\]|[^\]])*\]/gu, () => pick(PATH) + (rnd(3) === 0 ? ']' : ''))
    .replace(/\*/g, () => text(PATH, 3))
    .replace(/\?/g, () => pick(PATH))
  return rnd(2) === 0 ? path.replace(/\\/g, '') : path
}

function* cases(): Generator<[string, string]> {
  // The cases where picomatch 4.0.7 answered differently, and a "*" before a last backslash.
  yield* [
    ['scripts/ci/**', 'scripts/ci/a\nb'], ['scripts/ci/**', 'scripts/ci'], ['a?c', 'a/c'], ['src/[!t]*', 'src/a.ts'], ['src/[!t]*', 'src/t.ts'],
    ['src/**/x', 'src/x'], ['**/x', 'x'], ['app/(group)/**', 'app/(group)/p.ts'], ['*.md', 'x.md/'], ['"a"', 'a'], ['./a', 'a'], ['é?', 'é😀'],
    ['[[:alnum:]]', 'é'], ['', ''], ['', 'a'], ['*\\', '\\'], ['a*\\', 'a\\'], ['a\\', 'a\\'],
    // Openers past a bracket that closes early, and past a long run: a regex scan let these through.
    ['[+-[:digit:]@(a|b)[x]', '1ax'], ['src/[--[:alpha:]!(z)/[ab]', 'src/:k/a'], ['[aA-[:alpha:]@(b)]', 'Ab]'], ['[!([X-[:alpha:]', '['], [`${'[.'.repeat(1000)}@(a)`, `${'[.'.repeat(1000)}a`],
    // Over the step budget.
    [`*${'['.repeat(1000)}`, '['.repeat(4000)],
    // A range that ends in a [:class:], then a [.sym.] whose name is "]".
    ['[[:alpha:]X-[:alpha:]?[.zz.][.].]', 'a'], ['*[[:punct:]X-[:alpha:][[.-.][.].]', '[[].]'],
  ] as [string, string][]
  const files = git('ls-files', '-z').split('\0').filter((f) => f !== '')
  // Every path-list glob on every file; every other word with a glob character on itself and on a sample.
  const lists = new Set(git('grep', '-hE', '(Always-review|High-risk|Review-exempt) paths:').split('\n').flatMap((l) => current.tokenize(l.replace(/^.*? paths:/, ''))))
  const words = new Set(git('grep', '-hoIE', "[^][:space:]\"'`,]*[]*?[][^[:space:]\"'`,]*").split('\n'))
  for (const glob of lists) for (const file of files) yield [glob, file]
  for (const glob of words) for (const path of [glob, pathFor(glob), ...files.filter((_, i) => i % 97 === 0)]) yield [glob, path]
  for (let i = 0; i < pairs; i++) {
    const glob = rnd(200) === 0 ? run() : (rnd(5) === 0 ? '*' : '') + text(GLOB, 9)
    yield [glob, pathFor(glob)]
  }
}

const seen: [string, string, string][] = []
const count = { pairs: 0, matches: 0, otherErrors: 0, extended: 0, extendedNotEntered: 0, differences: 0 }
for (const [glob, path] of cases()) {
  entered.extmatch = false
  const answer = ask(old, glob, path)
  const want = entered.extmatch ? REFUSED : answer
  const got = verdict(current.globMatches, glob, path)
  count.pairs++
  if (want === 'true') count.matches++
  else if (want === REFUSED) count.extended++
  else if (want !== 'false') count.otherErrors++
  // A refusal does not depend on the path, so BASE need not enter the extended glob on this one.
  if (got === REFUSED && want !== REFUSED && /[!@?+*]\(/.test(glob)) {
    count.extendedNotEntered++
    continue
  }
  if (got !== want && ++count.differences <= 20) process.stdout.write(`DIFFERENCE ${JSON.stringify({ glob, path, want, got })}\n`)
  if (seen.length < 100_000 && glob.length < 100 && glob.includes('[')) seen.push([glob, path, want])
}
process.stdout.write(`seed ${seed}: ${JSON.stringify(count)}\n`)

const MUTANTS: Record<string, Mutation> = {
  'reads "[!x]" as "[x]"': ["const not = this.at(p) === '!' || this.at(p) === '^'", "const not = false"],
  'the scan reads "a-[:x:]" as "a", "-" and a class': ["if (at(q) !== '-' || at(q + 1) === ']') return q", 'if (q > 0) return q'],
}
let survived = 0
for (const [name, mutation] of Object.entries(MUTANTS)) {
  const { globMatches } = await mutant<typeof current>('src/paths/index.ts', [mutation])
  const caught = seen.filter(([glob, path, want]) => verdict(globMatches, glob, path) !== want).length
  if (caught === 0) survived++
  process.stdout.write(`mutant (${name}): ${caught} differences\n`)
}
process.exit(count.differences === 0 && count.matches > 0 && survived === 0 ? 0 : 1)