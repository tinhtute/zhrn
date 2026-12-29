#!/usr/bin/env bun
// Entry point. `zstack-cli plan` is dispatched before any other module loads, so a hook's
// guard call pays only for the plan code (R4 latency budget) and never for Effect.
// No top-level await: the compiled --bytecode build does not support it.

const argv = process.argv.slice(2)

function internalError(error: unknown): never {
  process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(3)
}

if (argv[0] === 'plan') {
  import('./plan/index')
    .then(({ runPlan }) => runPlan(argv.slice(1)))
    .then((code) => process.exit(code), internalError)
} else {
  // A reader that closes early (`zstack-cli git group | head -1`) makes the next stdout write fail
  // with EPIPE: exit quietly with 141 (128+SIGPIPE), as a program that signal kills does.
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE' || error.code === 'EBADF') process.exit(141)
    throw error
  })
  // The rest set the exit code and let the event loop drain: process.exit right after a write
  // to a pipe drops what does not fit its buffer (Bun writes to a pipe asynchronously).
  // Until then the code is 3: a loop that runs dry too early must not look like a success.
  process.exitCode = 3
  const run =
    argv[0] === 'check' && argv[1] === 'formal'
      ? import('./check/formal').then(({ runFormal }) => runFormal(argv.slice(2)))
      : import('./commands').then(({ runCommands }) => runCommands(argv))
  run.then((code) => void (process.exitCode = code), internalError)
}
