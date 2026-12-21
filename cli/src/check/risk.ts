// `zhrn check risk <base> <head>`: a port of the retired risk-facts script.
// Same facts, same JSON bytes, plus `hits` (R3): the check-risk.md § Checks rows
// that fire, so the size threshold lives in code. Path lists come from the shared
// AGENTS.md parser (R9).

import { GlobError, globMatches, pathLists } from '../paths/index'

export const RISK_HELP = `Print the mechanical facts behind check-risk.md § Checks as one JSON object.

Usage: zhrn check risk <base> <head>     (run inside the repository)

Diffs "<base>...<head>" (merge base to <head>) and prints:
  {"counted_lines": N, "excluded_lines": N, "excluded_paths": [...],
   "always_review_hits": [...], "hits": [...],
   "test_changes": {"removed_files": [...], "skip_markers_added": [...],
                    "assertions_removed": [...], "assertions_changed": [...]},
   "ci_config_touched": bool, "manifest_or_lockfile_touched": bool}

Lines are added plus deleted from --numstat; a binary file counts 0. Binary means
git finds a NUL byte near the start of the content, unless <base>'s
.gitattributes or the user's core.attributesFile sets "diff" on the path; a
"-diff" in any .gitattributes hides nothing. The machine's own
.git/info/attributes and system gitattributes still apply. Renames are split
into delete plus add, so a moved file counts in full.
Excluded from counted_lines:
  docs        *.md, docs/** at any depth
  tests       tests/**, test/**, spec/**, __tests__/** at any depth; basename
              *_test.*, test_*.*, *.test.*, *_spec.*, *.spec.*, *Test.java
  generated   linguist-generated in <base>'s .gitattributes (never the PR's
              own copy); basename *.generated.*
  lockfiles   *.lock, package-lock.json, pnpm-lock.yaml, go.sum
always_review_hits: changed paths matching AGENTS.md itself, .monows/proof-policy.json
  (both never exempt) or a glob on a
  "- Always-review paths:" line of <base>:AGENTS.md (missing file or line: none).
Review-exempt paths: changed paths matching a glob on a "- Review-exempt
  paths:" line of <base>:AGENTS.md are left out of always_review_hits,
  ci_config_touched and manifest_or_lockfile_touched. Read from <base>, so a
  PR cannot exempt itself; AGENTS.md itself is never exempt. A package.json is
  left out only when the diff proves a version-only bump: the file stays a
  regular file of the same mode, only the top-level "version" line changes, and
  it goes from one semver to a later one. Any other change to it, and JSON that
  is invalid or repeats a key, is not exempt.
hits: the check-risk.md § Checks rows the facts trigger, in this order:
  "size" when counted_lines > 400; "always_review" when always_review_hits is
  non-empty or ci_config_touched or manifest_or_lockfile_touched is true;
  "tests" when any test_changes list is non-empty.
removed_files: test-pattern paths deleted outright (a rename is not a removal).
skip_markers_added: "path:line: text" for each added line outside docs that
  matches #[ignore, @skip, .skip(, pytest.mark.skip, t.Skip(, xit(, xdescribe(,
  or test/it/describe with .todo( .todoIf( .skipIf( .if( .failing( .failingIf(,
  plus trivial assertions on a literal true.
assertions_removed: "path: -N" for each file outside docs whose diff removes
  N more assertion or test-case lines than it adds; listed only when the whole
  diff removes more than it adds.
assertions_changed: "path: N" for each file outside docs whose diff both
  removes and adds assertion or test-case lines, N the smaller count.
ci_config_touched: .github/**, .gitlab-ci.yml, .circleci/**.
manifest_or_lockfile_touched: a lockfile above or a manifest basename.

These are facts, not a verdict. Exit codes: 0 facts printed; 2 usage error,
unknown ref, no merge base, git missing, a glob the matcher refuses, or a git diff or
file read that failed (no facts are printed; git older than 2.41 lacks --attr-source and always fails
here).
`

const PREFIX = 'zhrn check risk'
/** Built-in risky paths, always-review and never exempt, besides AGENTS.md and the base's list. */
const BUILT_IN = ['AGENTS.md', '.monows/proof-policy.json']
const SIZE_LIMIT = 400

class RiskError extends Error {}

type GitResult = { ok: boolean; out: string; err: string; bytes: Uint8Array }

function git(args: string[], stdin?: Uint8Array, env?: Record<string, string>): GitResult {
  let result
  try {
    result = Bun.spawnSync(['git', ...args], {
      stdin: stdin ?? 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, ...env },
    })
  } catch {
    throw new RiskError(`${PREFIX}: git not found`)
  }
  return { ok: result.exitCode === 0, out: result.stdout.toString(), err: result.stderr.toString(), bytes: result.stdout }
}

const gitq = (args: string[], stdin?: Uint8Array, env?: Record<string, string>): GitResult =>
  git(['-c', 'core.quotepath=off', ...args], stdin, env)

const base = (p: string): string => p.slice(p.lastIndexOf('/') + 1)
const anyGlob = (globs: string[], s: string): boolean => globs.some((g) => globMatches(g, s))

const isDoc = (p: string): boolean => anyGlob(['*.md', 'docs/*', '*/docs/*'], p)
const isTest = (p: string): boolean =>
  anyGlob(['tests/*', '*/tests/*', 'test/*', '*/test/*', 'spec/*', '*/spec/*', '__tests__/*', '*/__tests__/*'], p) ||
  anyGlob(['*_test.*', 'test_*.*', '*.test.*', '*_spec.*', '*.spec.*', '*Test.java'], base(p))
const isLockfile = (p: string): boolean => anyGlob(['*.lock', 'package-lock.json', 'pnpm-lock.yaml', 'go.sum'], base(p))
const isManifest = (p: string): boolean =>
  anyGlob(
    ['Cargo.toml', 'package.json', 'go.mod', 'pyproject.toml', 'setup.py', 'setup.cfg', 'requirements*.txt', 'Pipfile',
      'Gemfile', '*.gemspec', 'pom.xml', 'build.gradle*', 'composer.json'],
    base(p),
  )
const isCi = (p: string): boolean => anyGlob(['.github/*', '.gitlab-ci.yml', '.circleci/*'], p)

// The script's ERE patterns; [[:space:]] is spelled out so \s's Unicode spaces stay out.
const SP = '[ \\t\\n\\v\\f\\r]'
const MARKER = new RegExp(
  '#\\[ignore|@skip|\\.skip\\(|pytest\\.mark\\.skip|t\\.Skip\\(|(^|[^A-Za-z0-9_])xit\\(|(^|[^A-Za-z0-9_])xdescribe\\(' +
    '|(^|[^A-Za-z0-9_])(test|it|describe)\\.(todo|todoIf|skipIf|if|failing|failingIf)\\(',
)
const TRIVIAL = new RegExp(
  `(^|[^A-Za-z0-9_])assert!\\(true\\)|(^|[^A-Za-z0-9_.])assert${SP}+True([^A-Za-z0-9_]|$)|(^|[^A-Za-z0-9_])expect\\(true\\)`,
)
const ASSERT = new RegExp(
  '(^|[^A-Za-z0-9_])assert(_[a-z]+)?!\\(|#\\[(tokio::)?test|(^|[^A-Za-z0-9_.])assert[ (]|self\\.assert[A-Z]|def test_' +
    '|(^|[^A-Za-z0-9_.])(expect|it|test)\\(|t\\.(Error|Errorf|Fatal|Fatalf)\\(|func Test' +
    `|^${SP}*(ok|bad|check|check_rc)${SP}+["']`,
)

/** The script's json_str: escape \ " TAB CR LF, then drop the other C0 controls. */
function jsonStr(s: string): string {
  const escaped = s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\t/g, '\\t')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  return `"${escaped}"`
}
const jsonArr = (items: string[]): string => `[${items.map(jsonStr).join(', ')}]`

/** NUL-separated fields, dropping the empty tail after the last NUL. */
function zfields(out: string): string[] {
  const fields = out.split('\0')
  if (fields[fields.length - 1] === '') fields.pop()
  return fields
}

// Semver 2.0.0. Numbers stop at 15 digits: Bun.semver.order misorders longer ones.
const NUM = '(?:0|[1-9][0-9]{0,14})'
const PRE = `(?:${NUM}|[0-9]*[A-Za-z-][0-9A-Za-z-]*)`
const SEMVER = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}(?:-${PRE}(?:\\.${PRE})*)?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$`)
const VERSION_LINE = /^([ \t]*"version"[ \t]*:[ \t]*")([^"\\]*)("[ \t]*,?[ \t]*\r?)$/

/** The top-level version of a JSON text; throws when the JSON is invalid or repeats a key. */
function topVersion(text: string): unknown {
  const value = JSON.parse(text)
  // The text without its whitespace must be what the value prints as. JSON.parse keeps the last of
  // two equal keys, so a repeated key (also one spelled with an escape) makes the two differ.
  if (text.replace(/("(?:[^"\\]|\\.)*")|[ \t\r\n]+/g, '$1') !== JSON.stringify(value)) throw new Error('ambiguous JSON')
  return value.version
}

/** Whether two package.json files differ only in a top-level "version" that goes up; any doubt is false. */
function isVersionBump(before: Uint8Array, after: Uint8Array): boolean {
  try {
    const [a, b] = [before, after].map((bytes) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)) as [string, string]
    const [aLines, bLines] = [a.split('\n'), b.split('\n')]
    const changed = aLines.flatMap((line, i) => (line === bLines[i] ? [] : [i]))
    if (aLines.length !== bLines.length || changed.length !== 1) return false
    const from = VERSION_LINE.exec(aLines[changed[0] as number] as string)
    const to = VERSION_LINE.exec(bLines[changed[0] as number] as string)
    if (from === null || to === null || from[1] !== to[1] || from[3] !== to[3]) return false
    const [old, next] = [from[2] as string, to[2] as string]
    // The one changed string is the top-level version only if both files parse to it.
    if (topVersion(a) !== old || topVersion(b) !== next) return false
    // Build metadata has no precedence, and Bun.semver.order misorders some of it ("+-"), so it goes first.
    const order = Bun.semver.order(old.replace(/\+.*/, ''), next.replace(/\+.*/, ''))
    return SEMVER.test(old) && SEMVER.test(next) && order < 0
  } catch {
    return false
  }
}

/** The facts as the script prints them, with `hits` on its own line after always_review_hits. */
export function riskFacts(baseRef: string, sha: string): string {
  const gitDir = git(['rev-parse', '--absolute-git-dir'])
  if (!gitDir.ok) throw new RiskError(`${PREFIX}: not a git repository`)
  for (const ref of [baseRef, sha]) {
    if (!git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).ok) throw new RiskError(`${PREFIX}: unknown commit: ${ref}`)
  }
  if (!git(['merge-base', baseRef, sha]).ok) throw new RiskError(`${PREFIX}: no merge base for ${baseRef} and ${sha}`)

  const agents = git(['show', `${baseRef}:AGENTS.md`])
  const lists = pathLists(agents.ok ? agents.out : '')
  const globs = [...BUILT_IN, ...lists['Always-review']]
  const exempt = lists['Review-exempt']

  const range = `${baseRef}...${sha}`
  // An index file that does not exist: with an index loaded, git may read a clean checked-out
  // file instead of its blob, and a conversion attribute makes the two differ.
  const noIndex = { GIT_INDEX_FILE: `${gitDir.out.trimEnd()}/zhrn-no-index` }
  // `git <attrs> diff <args>`, or a RiskError: a failed diff must never read as an empty one.
  const gitDiff = (attrs: string[], args: string[]): string => {
    const result = gitq([...attrs, 'diff', ...args], undefined, noIndex)
    if (!result.ok) throw new RiskError(`${PREFIX}: git diff ${args[0]} failed: ${result.err.split('\n')[0]}`)
    return result.out
  }
  // The two committed blobs the range compares at `p`, read raw: no attribute or textconv applies.
  const isVersionOnly = (p: string): boolean => {
    const f = zfields(gitDiff([], ['--raw', '-z', '--no-abbrev', '--no-renames', range]))
    const records = f.filter((_, i) => i % 2 === 0 && f[i + 1] === p)
    if (records.length !== 1) return false // two file names can decode to the same string
    const [oldMode, mode, oldBlob, blob, status] = (records[0] as string).slice(1).split(' ') as [string, string, string, string, string]
    if (status !== 'M' || oldMode !== mode || !mode.startsWith('100')) return false
    const read = (oid: string): Uint8Array => {
      const result = git(['cat-file', 'blob', oid])
      if (!result.ok) throw new RiskError(`${PREFIX}: git cat-file ${oid} failed: ${result.err.split('\n')[0]}`)
      return result.bytes
    }
    return isVersionBump(read(oldBlob), read(blob))
  }
  const isExempt = (p: string): boolean =>
    !BUILT_IN.includes(p) && anyGlob(exempt, p) && (base(p) !== 'package.json' || isVersionOnly(p))
  // Every diff is read twice and the facts are merged: by content alone (the empty tree has no
  // attributes, so no -diff hides text), and by the base's attributes (a trusted `diff` makes a
  // NUL file text, a trusted textconv decodes a file), never the change's own. --text is no
  // substitute: --numstat ignores it.
  const emptyTree = git(['hash-object', '-t', 'tree', '--stdin']).out.trim() // per object format; stdin is empty
  const byContent = ['-c', 'core.attributesFile=/dev/null', `--attr-source=${emptyTree}`]
  const byBase = [`--attr-source=${baseRef}`]
  // `a`, plus what only `b` has. Not a Set: two file names can decode to the same string.
  const union = (a: string[], b: string[]): string[] => {
    const rest = [...a]
    const extra = b.filter((x) => {
      const i = rest.indexOf(x)
      if (i >= 0) rest.splice(i, 1)
      return i < 0
    })
    return [...a, ...extra]
  }
  const numstat = (attrs: string[]): { path: string; count: number }[] => {
    const records = []
    for (const record of zfields(gitDiff(attrs, ['--numstat', '-z', '--no-renames', range]))) {
      const first = record.indexOf('\t')
      const second = record.indexOf('\t', first + 1)
      if (first < 0 || second < 0) continue
      const add = record.slice(0, first)
      const del = record.slice(first + 1, second)
      records.push({ path: record.slice(second + 1), count: (add === '-' ? 0 : Number(add)) + (del === '-' ? 0 : Number(del)) })
    }
    return records
  }
  // The larger count wins. Records pair by position: two file names can decode to the same string.
  const baseRecords = numstat(byBase)
  const files = numstat(byContent).map(({ path, count }, i) => ({ path, count: Math.max(count, baseRecords[i]?.count ?? 0) }))
  const paths = files.map((f) => f.path)

  const generated = new Set<string>()
  if (paths.length > 0) {
    const input = new TextEncoder().encode(paths.map((p) => p + '\0').join(''))
    const attr = gitq(['check-attr', '-z', '--stdin', `--source=${baseRef}`, 'linguist-generated'], input)
    const f = zfields(attr.out)
    for (let i = 0; i + 2 < f.length; i += 3) {
      if (f[i + 2] === 'set' || f[i + 2] === 'true') generated.add(f[i] as string)
    }
  }
  const isGenerated = (p: string): boolean => globMatches('*.generated.*', base(p)) || generated.has(p)

  let counted = 0
  let excluded = 0
  const excludedPaths: string[] = []
  const reviewHits: string[] = []
  let ci = false
  let manifest = false
  files.forEach(({ path: p, count: n }) => {
    if (isDoc(p) || isTest(p) || isLockfile(p) || isGenerated(p)) {
      excluded += n
      excludedPaths.push(p)
    } else counted += n
    if (isExempt(p)) return
    if (globs.some((g) => globMatches(g, p))) reviewHits.push(p)
    if (isCi(p)) ci = true
    if (isLockfile(p) || isManifest(p)) manifest = true
  })

  // Test files deleted outright; this diff keeps rename detection, so a rename stays R.
  const removedTests = (attrs: string[]): string[] => {
    const del = zfields(gitDiff(attrs, ['--name-status', '-z', '--diff-filter=D', range]))
    return del.filter((p, i) => i % 2 === 1 && del[i - 1] === 'D' && isTest(p))
  }
  const removed = union(removedTests(byContent), removedTests(byBase))

  const patchFacts = (attrs: string[]): { markers: string[]; asserts: string[]; changed: string[] } => {
    const markers: string[] = []
    const asserts: string[] = []
    const changed: string[] = []
    let allAdd = 0
    let allDel = 0
    for (const file of paths) {
      if (isDoc(file)) continue
      let line = 0
      let hunk = false
      let aAdd = 0
      let aDel = 0
      const out = gitDiff(attrs, ['-U0', '--no-renames', '--no-color', '--no-ext-diff', range, '--', `:(literal)${file}`])
      const lines = out.split('\n')
      lines.pop() // `read` drops a final line with no newline; git ends with one
      for (const l of lines) {
        if (l.startsWith('@@ ')) {
          hunk = true
          const after = l.slice(l.indexOf('+') + 1)
          line = Number.parseInt(after.split(/[, ]/)[0] ?? '', 10) || 0
        } else if (l.startsWith('+')) {
          if (!hunk) continue
          const text = l.slice(1)
          if (MARKER.test(text) || TRIVIAL.test(text)) markers.push(`${file}:${line}: ${text}`)
          if (ASSERT.test(text)) aAdd++
          line++
        } else if (l.startsWith('-')) {
          if (!hunk) continue
          if (ASSERT.test(l.slice(1))) aDel++
        }
      }
      if (aDel > aAdd) asserts.push(`${file}: -${aDel - aAdd}`)
      const changedN = Math.min(aDel, aAdd)
      if (changedN > 0) changed.push(`${file}: ${changedN}`)
      allAdd += aAdd
      allDel += aDel
    }
    // Assertions moved between files are a refactor: report only a net loss.
    return { markers, asserts: allDel > allAdd ? asserts : [], changed }
  }
  const content = patchFacts(byContent)
  const trusted = patchFacts(byBase)
  const markers = union(content.markers, trusted.markers)
  const asserts = union(content.asserts, trusted.asserts)
  const changed = union(content.changed, trusted.changed)

  const hits: string[] = []
  if (counted > SIZE_LIMIT) hits.push('size')
  if (reviewHits.length > 0 || ci || manifest) hits.push('always_review')
  if (removed.length + markers.length + asserts.length + changed.length > 0) hits.push('tests')

  return (
    '{\n' +
    `  "counted_lines": ${counted},\n` +
    `  "excluded_lines": ${excluded},\n` +
    `  "excluded_paths": ${jsonArr(excludedPaths)},\n` +
    `  "always_review_hits": ${jsonArr(reviewHits)},\n` +
    `  "hits": ${jsonArr(hits)},\n` +
    `  "test_changes": {"removed_files": ${jsonArr(removed)}, "skip_markers_added": ${jsonArr(markers)}, ` +
    `"assertions_removed": ${jsonArr(asserts)}, "assertions_changed": ${jsonArr(changed)}},\n` +
    `  "ci_config_touched": ${ci},\n` +
    `  "manifest_or_lockfile_touched": ${manifest}\n` +
    '}\n'
  )
}

/** `zhrn check risk <argv>`; resolves the exit code: 0 facts printed, 2 usage or git error. */
export function runRisk(argv: string[]): number {
  if (argv[0] === '-h' || argv[0] === '--help') {
    process.stdout.write(RISK_HELP)
    return 0
  }
  if (argv.length !== 2) {
    process.stderr.write(`usage: ${PREFIX} <base> <head>\n`)
    return 2
  }
  try {
    process.stdout.write(riskFacts(argv[0] as string, argv[1] as string))
    return 0
  } catch (error) {
    if (error instanceof GlobError) {
      process.stderr.write(`${PREFIX}: ${error.message}\n`)
      return 2
    }
    if (!(error instanceof RiskError)) throw error
    process.stderr.write(error.message + '\n')
    return 2
  }
}
