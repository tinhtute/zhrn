// `zstack-cli check proof [-t SECONDS] -- <cmd>...`: a port of the retired record-check script.
// Same semantics: each command runs through `sh -c` with stdout and stderr merged,
// a 300 s timeout per command, exit 0 when all pass, 1 when any fails, 2 on usage.
// The timeout is enforced in process (the script needed timeout/gtimeout on PATH,
// which stock macOS lacks): a command that outlives it is killed with its process
// group and reported as exit 124, the code GNU timeout and the pre-commit guard use.

import { constants } from 'node:os'
import { runChild } from './child'

const TIMEOUT_RC = 124

/** Runs `sh -c <cmd>` with stdout and stderr on one pipe; resolves its shell-style exit code and output. */
async function runOne(command: string, timeoutSec: number): Promise<{ rc: number; out: string }> {
  const run = await runChild(['sh', '-c', command], timeoutSec)
  const rc = run.timedOut ? TIMEOUT_RC : run.spawnError ? 127 : (run.code ?? 128 + (run.signal ? constants.signals[run.signal] : 0))
  return { rc, out: run.out }
}

/** `$(...)` drops trailing newlines; `printf '%s\n' "$out" | tail -n | sed 's/^/    /'`. */
function tail(out: string, n: number): string {
  const lines = out.replace(/\n+$/, '').split('\n').slice(-n)
  return lines.map((line) => `    ${line}\n`).join('')
}

/** `zstack-cli check proof -t <timeout> -- <commands>`; resolves the exit code. */
export async function runProof(commands: readonly string[], timeout: number): Promise<number> {
  let failed = 0
  for (const command of commands) {
    process.stdout.write(`🧪 proof: ${command}\n`)
    const { rc, out } = await runOne(command, timeout)
    if (rc !== 0) {
      failed++
      process.stdout.write(`❌ FAIL (exit ${rc})\n${tail(out, 10)}`)
    } else {
      process.stdout.write('✅ PASS\n')
      if (out.replace(/\n+$/, '') !== '') process.stdout.write(tail(out, 3))
    }
  }
  const total = commands.length
  if (failed !== 0) {
    process.stdout.write(
      `\n❌ ${failed} of ${total} proof command(s) failed — do not write an APPROVED entry citing these.\n`,
    )
    return 1
  }
  process.stdout.write(`\n✅ ${total} proof command(s) passed — safe to cite in a Validation entry.\n`)
  return 0
}
