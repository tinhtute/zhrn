// `zstack-cli git group`: group the staged files into commit kinds: deps, config, test, docs, code.
// A manifest stays with its lockfile (deps); a co-located test stays with its source (code).
// Prints "<kind>: <file>" lines in C byte order. Exit: 0 ok, 2 not a git repository.
//
// A straight port of the shell case table: the kind patterns are shell globs where
// `*` also crosses `/`; the deps table matches the basename, the rest the whole path.
// Paths are read as latin1 and written back as the same bytes, so a name that is not
// valid UTF-8 prints unchanged and sorts by its bytes.

import { spawnSync } from 'node:child_process'
import { NOT_A_REPO, inRepo, writeBytes } from './scan'

function glob(patterns: string[]): RegExp {
  const alt = patterns.map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[\\s\\S]*'))
  return new RegExp(`^(?:${alt.join('|')})$`)
}

const DEPS = glob([
  'package.json', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'go.mod', 'go.sum', 'Cargo.toml',
  'Cargo.lock', 'pyproject.toml', 'requirements*.txt', 'poetry.lock', 'uv.lock',
])
const CONFIG = glob(['.claude/*', '*/.claude/*'])
const TEST_DIR = glob(['tests/*', '*/tests/*', '__tests__/*', '*/__tests__/*'])
const TEST_NAME = glob(['*_test.*', '*.spec.*', '*.test.*', 'test_*.py'])
const DOCS = glob(['*.md', '*.txt'])

function basename(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? p : p.slice(i + 1)
}

function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '.' : i === 0 ? '/' : p.slice(0, i)
}

/** Is the source file a co-located test covers staged, as `<dir>/<source>` or a root-level `<source>`? */
export function hasSource(file: string, present: Set<string>): boolean {
  const d = dirname(file)
  const b = basename(file)
  const candidates = [
    b.replace('_test.', '.'),
    b.replace('.spec.', '.'),
    b.replace('.test.', '.'),
    b.startsWith('test_') ? b.slice(5) : b,
  ]
  return candidates.some((c) => c !== b && (present.has(`${d}/${c}`) || present.has(c)))
}

export function kindOf(file: string, present: Set<string>): string {
  if (DEPS.test(basename(file))) return 'deps'
  if (CONFIG.test(file)) return 'config'
  if (TEST_DIR.test(file)) return 'test'
  if (TEST_NAME.test(file)) return hasSource(file, present) ? 'code' : 'test'
  if (DOCS.test(file)) return 'docs'
  return 'code'
}

/** The "<kind>: <file>" lines for a staged list, sorted bytewise (`LC_ALL=C sort`). */
export function groupLines(staged: string[]): string[] {
  const present = new Set(staged)
  return staged
    .map((f) => `${kindOf(f, present)}: ${f}`)
    .sort((a, b) => Buffer.compare(Buffer.from(a, 'latin1'), Buffer.from(b, 'latin1')))
}

export function runGroup(cwd?: string): number {
  if (!inRepo(cwd)) {
    process.stderr.write(NOT_A_REPO)
    return 2
  }
  const r = spawnSync('git', ['diff', '--cached', '--name-only'], { cwd, encoding: 'latin1', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 30 })
  // Like the shell's process substitution, a failing `git diff` reads as an empty stage.
  const staged = (r.stdout ?? '').split('\n').filter((l) => l !== '')
  writeBytes(groupLines(staged).map((l) => `${l}\n`).join(''))
  return 0
}
