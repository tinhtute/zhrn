// `zhrn check formal`: runs one checker command and classifies its result as one of
// five outcomes, each with its own exit code (R6). Generic: no tool's exit codes are
// built in. Checkers share exit codes between a counterexample and a broken setup
// (`bun test` exits 1 for a failing property and for a file that does not parse), so
// a violation is reported only on a signal the caller declares, and anything the
// wrapper cannot classify is a spec error, never a violation.

import { spawn } from 'node:child_process'
import { constants } from 'node:os'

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
export const DEFAULT_FORMAL_TIMEOUT = 280
const MAX_DELAY = 2 ** 31 - 1

export type Outcome = 'pass' | 'violation' | 'inconclusive' | 'tool missing' | 'spec error'
export const OUTCOME_EXIT: Record<Outcome, number> = {
  pass: 0,
  violation: 10,
  inconclusive: 20,
  'tool missing': 30,
  'spec error': 40,
}

type Options = {
  expect: 'pass' | 'violation' | undefined
  timeout: number
  violationExit: number | undefined
  violationMatch: RegExp | undefined
  command: string[]
}
type Parsed = { help: true } | ({ help: false } & Options) | null

function parse(argv: string[]): Parsed {
  const opts: Options = {
    expect: undefined,
    timeout: DEFAULT_FORMAL_TIMEOUT,
    violationExit: undefined,
    violationMatch: undefined,
    command: [],
  }
  let i = 0
  const value = (): string | undefined => argv[++i]
  for (; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--') {
      opts.command = argv.slice(i + 1)
      return opts.command.length === 0 ? null : { help: false, ...opts }
    }
    if (arg === '-h' || arg === '--help') return { help: true }
    if (arg === '--expect') {
      const v = value()
      // a second --expect would let the text `--expect violation` stand in a command that expects pass
      if (opts.expect !== undefined || (v !== 'pass' && v !== 'violation')) return null
      opts.expect = v
    } else if (arg === '-t' || (arg.startsWith('-t') && arg.length > 2)) {
      const v = arg === '-t' ? value() : arg.slice(2)
      if (v === undefined || !/^\d+(\.\d+)?$/.test(v)) return null
      opts.timeout = Number(v)
    } else if (arg === '--violation-exit') {
      const v = value()
      // 126 and 127 classify as tool missing first, so they could never mean violation.
      if (v === undefined || !/^\d+$/.test(v)) return null
      const n = Number(v)
      if (n < 1 || n > 255 || n === 126 || n === 127) return null
      opts.violationExit = n
    } else if (arg === '--violation-match') {
      const v = value()
      if (v === undefined || v === '') return null
      try {
        opts.violationMatch = new RegExp(v, 'm')
      } catch {
        return null
      }
    } else {
      return null
    }
  }
  return null // no `--`: the command boundary is required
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
    const timer =
      timeoutSec > 0 && timeoutSec * 1000 <= MAX_DELAY
        ? setTimeout(() => {
            timedOut = true
            killGroup('SIGTERM')
          }, timeoutSec * 1000)
        : undefined
    let done = false
    const finish = (run: Omit<Run, 'out' | 'timedOut'>) => {
      if (done) return
      done = true
      if (timer) clearTimeout(timer)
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
  const parsed = parse(argv)
  // --expect violation with no declared signal could never be satisfied honestly: fail closed.
  const undeclared =
    parsed !== null &&
    !parsed.help &&
    parsed.expect === 'violation' &&
    parsed.violationExit === undefined &&
    parsed.violationMatch === undefined
  if (parsed === null || undeclared) {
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
