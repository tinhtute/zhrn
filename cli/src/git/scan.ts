// `zhrn git scan`: scan the staged files for secrets and risky filenames. Prints
// file:line only, never the value. Exit: 0 clean, 1 hit, 2 not a git repository.
//
// The secret match is git's own: the same `git grep --cached -nE <pattern>` over the
// added/copied/modified/renamed staged paths, so the ERE (with `[[:space:]]`) is
// git's, never a JS regex. Paths travel as raw bytes, as in the shell: git's output is
// read as latin1 (one char per byte) and the NUL-separated list goes to `xargs -0 -r`
// on stdin, so a name that is not valid UTF-8 is still scanned and printed unchanged.
// Named difference from the shell original: each hit and each risky file prints as one
// line, even when its path holds a space or a glob character; the shell word-split (and
// globbed) those into several lines.

import { spawnSync } from 'node:child_process'

export const SECRET_PATTERN =
  "AKIA[0-9A-Z]{16}|-----BEGIN ([A-Z]+ )*PRIVATE KEY|://[^/:@ ]+:[^/@ ]+@|(api[_-]?key|token|password|secret)[\"']?[[:space:]]*[:=]"
const RISKY_FILE = /(^|\/)(\.env(\..*)?|[^/]*\.(key|pem|p12)|credentials\.json|secrets\.json)$/
const EXAMPLE = /\.example$/
export const NOT_A_REPO = 'usage: run inside a git repository\n'

/** Run a command; stdout as latin1, so every byte maps to one char and back (Buffer.from(s, 'latin1')). */
function run(cmd: string, args: string[], cwd?: string, input?: string): { rc: number; out: string } {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: 'latin1',
    input: input === undefined ? undefined : Buffer.from(input, 'latin1'),
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'],
    maxBuffer: 1 << 30,
  })
  return { rc: r.status ?? 1, out: r.stdout ?? '' }
}

function git(args: string[], cwd?: string): { rc: number; out: string } {
  return run('git', args, cwd)
}

/** Write latin1 text back out as the bytes it was read from. */
export function writeBytes(text: string): void {
  process.stdout.write(Buffer.from(text, 'latin1'))
}

export function inRepo(cwd?: string): boolean {
  return git(['rev-parse', '--git-dir'], cwd).rc === 0
}

function lines(text: string): string[] {
  return text.split('\n').filter((l) => l !== '')
}

/** `file:line` for every staged line matching the secret pattern (what `cut -d: -f1-2` keeps). */
export function secretHits(cwd?: string): string[] {
  const list = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], cwd).out
  // No staged path, no grep: `git grep --cached -- ` with no pathspec would search the whole index.
  if (list.replaceAll('\0', '') === '') return []
  // xargs splits a huge stage under ARG_MAX and passes each name's bytes untouched.
  const out = run('xargs', ['-0', '-r', 'git', 'grep', '--cached', '-nE', SECRET_PATTERN, '--'], cwd, list).out
  return lines(out).map((l) => l.split(':').slice(0, 2).join(':'))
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
  writeBytes(out)
  return 1
}
