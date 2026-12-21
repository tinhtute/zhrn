// `zhrn check proof [-t SECONDS] -- <cmd>...`: a port of the retired record-check script.
// Same semantics: each command runs through `sh -c` with stdout and stderr merged,
// a 300 s timeout per command, exit 0 when all pass, 1 when any fails, 2 on usage.
// The timeout is enforced in process (the script needed timeout/gtimeout on PATH,
// which stock macOS lacks): a command that outlives it is killed with its process
// group and reported as exit 124, the code GNU timeout and the pre-commit guard use.

import { spawn } from 'node:child_process'
import { constants } from 'node:os'

export const PROOF_HELP = `Convenience proof runner for ## Validation entries.

Usage: zhrn check proof [-t SECONDS] -- "cmd1" "cmd2" ...

NOT the guarantee. The pre-commit hook re-executes every proof command of a
newly added APPROVED/APPROVE_WITH_REQUESTS entry from staged bytes itself.
This command only lets an agent sanity-run the exact commands it is about to
cite, under identical semantics: \`sh -c\`, 5-minute timeout per command
(-t SECONDS overrides it; 0 disables it), exit 0 required. A command that
times out is sent SIGTERM, then SIGKILL 3 s later if it still runs, and is
reported as exit 124. SECONDS is a plain number (5, 2.5); anything else,
such as the suffixes GNU timeout takes (5s, 1m) or 1e3, is a usage error.

Exit codes: 0 all proofs pass; 1 at least one failed; 2 usage error.
`

const USAGE = 'usage: zhrn check proof [-t seconds] -- cmd...\n'
export const DEFAULT_TIMEOUT = 300
const TIMEOUT_RC = 124
const MAX_DELAY = 2 ** 31 - 1
/** On a timeout the group gets SIGTERM, then SIGKILL if it has not closed this many ms later. */
export const KILL_GRACE_MS = 3000

type Parsed = { help: true } | { help: false; timeout: number; commands: string[] } | null

/** getopts ":t:h": flags until `--` or the first non-option; `-t5` and `-t 5`; the last -t wins. */
function parse(argv: string[]): Parsed {
  let timeout = DEFAULT_TIMEOUT
  let i = 0
  for (; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--') {
      i++
      break
    }
    if (!arg.startsWith('-') || arg === '-') break
    for (let j = 1; j < arg.length; j++) {
      const flag = arg[j]
      if (flag === 'h') return { help: true }
      if (flag !== 't') return null
      let value = arg.slice(j + 1)
      if (value === '') {
        if (i + 1 >= argv.length) return null
        value = argv[++i] as string
      }
      if (!/^\d+(\.\d+)?$/.test(value)) return null
      timeout = Number(value)
      break
    }
  }
  const commands = argv.slice(i)
  return commands.length === 0 ? null : { help: false, timeout, commands }
}

/** Runs `sh -c <cmd>` with stdout and stderr on one pipe; resolves its shell-style exit code and output. */
function runOne(command: string, timeoutSec: number): Promise<{ rc: number; out: string }> {
  return new Promise((resolve) => {
    const killGroup = (signal: NodeJS.Signals) => {
      try {
        process.kill(-(child.pid as number), signal)
      } catch {
        // the group is already gone
      }
    }
    // The proof runs in its own process group so a timeout kills all of it; an
    // interrupt of zhrn itself is forwarded, or the group would outlive it. The
    // handlers are set before the spawn: a signal in between would kill zhrn alone.
    const forwarded = (['SIGINT', 'SIGTERM', 'SIGHUP'] as const).map((signal) => {
      const handler = () => {
        killGroup(signal)
        process.exit(128 + (constants.signals[signal] ?? 0))
      }
      process.on(signal, handler)
      return () => process.off(signal, handler)
    })
    // `exec ... 2>&1` puts both streams of the proof on the one stdout pipe, in order.
    const child = spawn('sh', ['-c', 'exec sh -c "$1" 2>&1', 'sh', command], {
      stdio: ['inherit', 'pipe', 'inherit'],
      detached: true,
    })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    let timedOut = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    // setTimeout overflows past 2^31-1 ms; a longer -t is unbounded in practice.
    const timer =
      timeoutSec > 0 && timeoutSec * 1000 <= MAX_DELAY
        ? setTimeout(() => {
            timedOut = true
            killGroup('SIGTERM')
            // a proof that ignores TERM must not outlive -t
            killTimer = setTimeout(() => killGroup('SIGKILL'), KILL_GRACE_MS)
          }, timeoutSec * 1000)
        : undefined
    const finish = (rc: number) => {
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      for (const off of forwarded) off()
      resolve({ rc, out: Buffer.concat(chunks).toString() })
    }
    child.on('error', () => finish(127))
    child.on('close', (code, signal) => {
      if (timedOut) return finish(TIMEOUT_RC)
      if (code !== null) return finish(code)
      finish(128 + (signal ? (constants.signals[signal] ?? 0) : 0))
    })
  })
}

/** `$(...)` drops trailing newlines; `printf '%s\n' "$out" | tail -n | sed 's/^/    /'`. */
function tail(out: string, n: number): string {
  const lines = out.replace(/\n+$/, '').split('\n').slice(-n)
  return lines.map((line) => `    ${line}\n`).join('')
}

/** `zhrn check proof <argv>`; resolves the exit code. */
export async function runProof(argv: string[]): Promise<number> {
  const parsed = parse(argv)
  if (parsed === null) {
    process.stderr.write(USAGE)
    return 2
  }
  if (parsed.help) {
    process.stdout.write(PROOF_HELP)
    return 0
  }
  let failed = 0
  for (const command of parsed.commands) {
    process.stdout.write(`🧪 proof: ${command}\n`)
    const { rc, out } = await runOne(command, parsed.timeout)
    if (rc !== 0) {
      failed++
      process.stdout.write(`❌ FAIL (exit ${rc})\n${tail(out, 10)}`)
    } else {
      process.stdout.write('✅ PASS\n')
      if (out.replace(/\n+$/, '') !== '') process.stdout.write(tail(out, 3))
    }
  }
  const total = parsed.commands.length
  if (failed !== 0) {
    process.stdout.write(
      `\n❌ ${failed} of ${total} proof command(s) failed — do not write an APPROVED entry citing these.\n`,
    )
    return 1
  }
  process.stdout.write(`\n✅ ${total} proof command(s) passed — safe to cite in a Validation entry.\n`)
  return 0
}
