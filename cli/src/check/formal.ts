// `zhrn check formal`: runs one checker command and classifies its result as one of
// five outcomes, each with its own exit code (R6). Generic: no tool's exit codes are
// built in. Checkers share exit codes between a counterexample and a broken setup
// (`bun test` exits 1 for a failing property and for a file that does not parse), so
// a violation is reported only on a signal the caller declares, and anything the
// wrapper cannot classify is a spec error, never a violation.

import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { DEFAULT_FORMAL_TIMEOUT, parseFormalArgs, type FormalArgs, type FormalOptions as Options } from '../plan/guard'

// The option parser lives in the plan guard (which reads proofs' wrapper options with it) because
// src/plan may not import from src/check (R9); re-exported so this module stays the CLI's surface.
export { DEFAULT_FORMAL_TIMEOUT, parseFormalArgs, type FormalArgs }

export const FORMAL_HELP = `Run one model or property checker and classify its result.

Usage: zhrn check formal [--expect pass|violation] [-t SECONDS]
                         [--violation-exit N] [--violation-match REGEX] -- <cmd> [args...]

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

--expect pass|violation: exit 0 when the outcome is that one, else 1. A missing
tool, a timeout or a spec error never satisfies --expect violation, and
--expect violation without --violation-exit or --violation-match is a usage
error.

Exit codes: 0 pass (or the expected outcome); 1 not the expected outcome;
2 usage error; 10 violation; 20 inconclusive; 30 tool missing; 40 spec error.
`

const USAGE =
  'usage: zhrn check formal [--expect pass|violation] [-t seconds] [--violation-exit n] [--violation-match regex] -- cmd [args...]\n'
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

function tail(out: string, n: number): string {
  const trimmed = out.replace(/\n+$/, '')
  if (trimmed === '') return ''
  return trimmed
    .split('\n')
    .slice(-n)
    .map((line) => `    ${line}\n`)
    .join('')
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
  const run = await runChecker(parsed.command, parsed.timeout)
  const outcome = classify(run, parsed)
  const why = run.timedOut
    ? `timeout after ${parsed.timeout} s`
    : run.spawnError
      ? 'not found or not executable'
      : run.signal !== null
        ? `killed by ${run.signal}`
        : `exit ${run.code}`
  process.stdout.write(`🔎 formal: ${parsed.command.join(' ')}\nformal: ${outcome} (${why})\n${tail(run.out, 10)}`)
  if (parsed.expect === undefined) return OUTCOME_EXIT[outcome]
  if (outcome === parsed.expect) {
    process.stdout.write(`✅ expected ${parsed.expect}\n`)
    return 0
  }
  process.stdout.write(`❌ expected ${parsed.expect}, got ${outcome}\n`)
  return 1
}
