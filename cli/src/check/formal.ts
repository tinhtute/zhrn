// `zhrn check formal`: runs one checker command and classifies its result as one of
// five outcomes, each with its own exit code (R6). Generic: no tool's exit codes are
// built in. Checkers share exit codes between a counterexample and a broken setup
// (`bun test` exits 1 for a failing property and for a file that does not parse), so
// a violation is reported only on a signal the caller declares, and anything the
// wrapper cannot classify is a spec error, never a violation.

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { constants } from 'node:os'
import { DEFAULT_FORMAL_TIMEOUT, parseFormalArgs, type FormalArgs, type FormalOptions as Options } from '../plan/guard'

// The option parser lives in the plan guard (which reads proofs' wrapper options with it) because
// src/plan may not import from src/check (R9); re-exported so this module stays the CLI's surface.
export { DEFAULT_FORMAL_TIMEOUT, parseFormalArgs, type FormalArgs }

export const FORMAL_HELP = `Run one model or property checker and classify its result.

Usage: zhrn check formal [--expect pass|violation] [-t SECONDS]
                         [--violation-exit N] [--violation-match REGEX]
                         [--source PATH... --synced SHA256] -- <cmd> [args...]

Everything after -- is one command and its arguments, run directly (no shell;
use -- sh -c '...' for a pipeline). stdout and stderr are merged. The outcome:

  outcome        exit  when (first rule that holds)
  inconclusive   20    the command outlived -t SECONDS (default 280; 0 disables)
                       or was killed by a signal
  tool missing   30    the command is not found or not executable, or it
                       exited 126 or 127
  pass           0     the command exited 0
  violation      10    the command matched every declared signal:
                       --violation-exit N (its exit code is N) and
                       --violation-match REGEX (its merged output matches)
  spec error     40    any other non-zero exit, for example a parse error

No tool's codes are built in: a checker that shares one exit code between a
counterexample and a parse error needs --violation-match.

--source PATH (repeatable) with --synced SHA256: for a hand-written model, the
files it restates and the digest of their contents when it was last compared
with them. With another digest the outcome is spec error and the command does
not run: compare the model with the files, then use the digest it prints.

--expect pass|violation: exit 0 when the outcome is that one, else 1. A missing
tool, a timeout or a spec error never satisfies --expect violation, and
--expect violation without --violation-exit or --violation-match is a usage
error.

Exit codes: 0 pass (or the expected outcome); 1 not the expected outcome;
2 usage error; 10 violation; 20 inconclusive; 30 tool missing; 40 spec error.
`

const USAGE =
  'usage: zhrn check formal [--expect pass|violation] [-t seconds] [--violation-exit n] [--violation-match regex] [--source path... --synced sha256] -- cmd [args...]\n'
const MAX_DELAY = 2 ** 31 - 1
/** On a timeout the group gets SIGTERM, then SIGKILL if it has not closed this many ms later. */
export const KILL_GRACE_MS = 3000

export type Outcome = 'pass' | 'violation' | 'inconclusive' | 'tool missing' | 'spec error'
export const OUTCOME_EXIT: Record<Outcome, number> = {
  pass: 0,
  violation: 10,
  inconclusive: 20,
  'tool missing': 30,
  'spec error': 40,
}

type Run = { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; spawnError: boolean; out: string }

/** Runs argv in its own process group with stdout and stderr merged; kills the group on timeout. */
function runChecker(command: string[], timeoutSec: number): Promise<Run> {
  return new Promise((resolve) => {
    const killGroup = (signal: NodeJS.Signals) => {
      try {
        process.kill(-(child.pid as number), signal)
      } catch {
        // the group is already gone
      }
    }
    const forwarded = (['SIGINT', 'SIGTERM', 'SIGHUP'] as const).map((signal) => {
      const handler = () => {
        killGroup(signal)
        process.exit(128 + (constants.signals[signal] ?? 0))
      }
      process.on(signal, handler)
      return () => process.off(signal, handler)
    })
    const [file, ...args] = command as [string, ...string[]]
    const child = spawn(file, args, { stdio: ['inherit', 'pipe', 'pipe'], detached: true })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk))
    let timedOut = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    const timer =
      timeoutSec > 0 && timeoutSec * 1000 <= MAX_DELAY
        ? setTimeout(() => {
            timedOut = true
            killGroup('SIGTERM')
            // a checker that ignores TERM must not outlive -t
            killTimer = setTimeout(() => killGroup('SIGKILL'), KILL_GRACE_MS)
          }, timeoutSec * 1000)
        : undefined
    let done = false
    const finish = (run: Omit<Run, 'out' | 'timedOut'>) => {
      if (done) return
      done = true
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      for (const off of forwarded) off()
      resolve({ ...run, timedOut, out: Buffer.concat(chunks).toString() })
    }
    child.on('error', () => finish({ code: null, signal: null, spawnError: true }))
    child.on('close', (code, signal) => finish({ code, signal, spawnError: false }))
  })
}

/** The outcome rules, in the order FORMAL_HELP lists them. */
export function classify(run: Run, opts: Pick<Options, 'violationExit' | 'violationMatch'>): Outcome {
  if (run.timedOut || (run.code === null && run.signal !== null)) return 'inconclusive'
  if (run.spawnError || run.code === 126 || run.code === 127) return 'tool missing'
  if (run.code === 0) return 'pass'
  const declared = opts.violationExit !== undefined || opts.violationMatch !== undefined
  const exitOk = opts.violationExit === undefined || run.code === opts.violationExit
  const matchOk = opts.violationMatch === undefined || opts.violationMatch.test(run.out)
  return declared && exitOk && matchOk ? 'violation' : 'spec error'
}

/** The digest --synced holds: each source's path and the sha256 of its bytes, in the order given; or the path that cannot be read. */
export function syncDigest(sources: string[]): { digest: string } | { unread: string } {
  const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')
  const lines: string[] = []
  for (const path of sources) {
    try {
      lines.push(`${sha256(readFileSync(path))}  ${path}\n`)
    } catch {
      return { unread: path }
    }
  }
  return { digest: sha256(lines.join('')) }
}

/** Why a hand-written model may no longer match its sources, or null. */
function stale({ sources, synced }: Options): string | null {
  if (synced === undefined) return null
  const now = syncDigest(sources)
  if ('unread' in now) return `stale: cannot read the source ${now.unread}`
  return now.digest === synced ? null : `stale: ${sources.join(', ')} changed since the model was compared with it; compare again, then --synced ${now.digest}`
}

function tail(out: string, n: number): string {
  const trimmed = out.replace(/\n+$/, '')
  if (trimmed === '') return ''
  return trimmed
    .split('\n')
    .slice(-n)
    .map((line) => `    ${line}\n`)
    .join('')
}

function ended(run: Run, timeout: number): string {
  if (run.timedOut) return `timeout after ${timeout} s`
  if (run.spawnError) return 'not found or not executable'
  return run.signal !== null ? `killed by ${run.signal}` : `exit ${run.code}`
}

/** `zhrn check formal <argv>`; resolves the exit code. */
export async function runFormal(argv: string[]): Promise<number> {
  const parsed = parseFormalArgs(argv)
  if (parsed === null) {
    process.stderr.write(USAGE)
    return 2
  }
  if (parsed.help) {
    process.stdout.write(FORMAL_HELP)
    return 0
  }
  const why = stale(parsed)
  const run = why === null ? await runChecker(parsed.command, parsed.timeout) : null
  const outcome = run === null ? 'spec error' : classify(run, parsed)
  process.stdout.write(`🔎 formal: ${parsed.command.join(' ')}\nformal: ${outcome} (${why ?? ended(run!, parsed.timeout)})\n${tail(run?.out ?? '', 10)}`)
  if (parsed.expect === undefined) return OUTCOME_EXIT[outcome]
  if (outcome === parsed.expect) {
    process.stdout.write(`✅ expected ${parsed.expect}\n`)
    return 0
  }
  process.stdout.write(`❌ expected ${parsed.expect}, got ${outcome}\n`)
  return 1
}
