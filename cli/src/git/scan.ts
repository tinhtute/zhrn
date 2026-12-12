// `zhrn git scan`: scan the staged files for secrets and risky filenames. Prints
// file:line only, never the value. Exit: 0 clean, 1 hit, 2 not a git repository.
//
// The secret match is git's own: the same `git grep --cached -nE <pattern>` over the
// added/copied/modified/renamed staged paths, so the ERE (with `[[:space:]]`) is
// git's, never a JS regex. Named difference from the shell original: each hit and
// each risky file prints as one line, even when its path holds a space or a glob
// character; the shell word-split (and globbed) those into several lines.

import { spawnSync } from 'node:child_process'

export const SECRET_PATTERN =
  "AKIA[0-9A-Z]{16}|-----BEGIN ([A-Z]+ )*PRIVATE KEY|://[^/:@ ]+:[^/@ ]+@|(api[_-]?key|token|password|secret)[\"']?[[:space:]]*[:=]"
const RISKY_FILE = /(^|\/)(\.env(\..*)?|[^/]*\.(key|pem|p12)|credentials\.json|secrets\.json)$/
const EXAMPLE = /\.example$/
/** Paths per `git grep` call, so a huge stage stays under ARG_MAX (xargs splits the same way). */
const CHUNK = 1000

export const NOT_A_REPO = 'usage: run inside a git repository\n'

function git(args: string[], cwd?: string): { rc: number; out: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 30 })
  return { rc: r.status ?? 1, out: r.stdout ?? '' }
}

export function inRepo(cwd?: string): boolean {
  return git(['rev-parse', '--git-dir'], cwd).rc === 0
}

function lines(text: string): string[] {
  return text.split('\n').filter((l) => l !== '')
}

/** `file:line` for every staged line matching the secret pattern (what `cut -d: -f1-2` keeps). */
export function secretHits(cwd?: string): string[] {
  const paths = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], cwd)
    .out.split('\0')
    .filter((p) => p !== '')
  const hits: string[] = []
  // No staged path, no grep: `git grep --cached -- ` with no pathspec would search the whole index.
  for (let i = 0; i < paths.length; i += CHUNK) {
    const out = git(['grep', '--cached', '-nE', SECRET_PATTERN, '--', ...paths.slice(i, i + CHUNK)], cwd).out
    for (const l of lines(out)) hits.push(l.split(':').slice(0, 2).join(':'))
  }
  return hits
}

/** Staged added/copied/modified/renamed paths whose name looks like a secret store, minus `*.example`. */
export function riskyFiles(cwd?: string): string[] {
  return lines(git(['diff', '--cached', '--name-only', '--diff-filter=ACMR'], cwd).out).filter(
    (p) => RISKY_FILE.test(p) && !EXAMPLE.test(p),
  )
}

export function runScan(cwd?: string): number {
  if (!inRepo(cwd)) {
    process.stderr.write(NOT_A_REPO)
    return 2
  }
  const hits = secretHits(cwd)
  const files = riskyFiles(cwd)
  let out = ''
  for (const h of hits) out += `secret: ${h}\n`
  for (const f of files) out += `file: ${f}\n`
  if (out === '') {
    process.stdout.write('ok\n')
    return 0
  }
  process.stdout.write(out)
  return 1
}
