#!/usr/bin/env bun
// Entry point. `zhrn plan` is dispatched before the installer modules load, so
// a hook's guard call pays only for the plan code (R4 latency budget). `zhrn check`
// loads its own module the same way (as do `zhrn git` and `zhrn pr`), so the plan
// path imports nothing from check/, git/ or pr/.
// No top-level await: the compiled --bytecode build does not support it.

/**
 * `check`, `git` and `pr` can print more than a pipe buffer holds, and process.exit right
 * after that write drops the tail (Bun's stdout write to a pipe is asynchronous). They set
 * the exit code and let the event loop drain instead; they hold no other handle.
 */
function exitWhenDrained(code: number): void {
  process.exitCode = code
}

/**
 * A reader that closes early (`zhrn git group | head -1`) makes the next stdout write
 * fail with EPIPE. Exit quietly with 141 (128+SIGPIPE), as the shell originals did when
 * the same signal killed them, instead of Bun's error dump and rc 1.
 */
function quietOnClosedStdout(): void {
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EPIPE' || error.code === 'EBADF') process.exit(141)
    throw error
  })
}

if (process.argv[2] === 'plan') {
  import('./plan/index')
    .then(({ runPlan }) => runPlan(process.argv.slice(3)))
    .then(
      (code) => process.exit(code),
      (error) => {
        process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
        process.exit(3)
      },
    )
} else if (process.argv[2] === 'check') {
  quietOnClosedStdout()
  import('./check/index')
    .then(({ runCheck }) => runCheck(process.argv.slice(3)))
    .then(
      exitWhenDrained,
      (error) => {
        process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
        process.exit(3)
      },
    )
} else if (process.argv[2] === 'git') {
  quietOnClosedStdout()
  import('./git/index')
    .then(({ runGit }) => runGit(process.argv.slice(3)))
    .then(
      exitWhenDrained,
      (error) => {
        process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
        process.exit(3)
      },
    )
} else if (process.argv[2] === 'pr') {
  quietOnClosedStdout()
  import('./pr/index')
    .then(({ runPr }) => runPr(process.argv.slice(3)))
    .then(
      exitWhenDrained,
      (error) => {
        process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
        process.exit(3)
      },
    )
} else if (process.argv[2] === 'teamwork') {
  import('./teamwork/cli')
    .then(({ runTeamworkCli }) => runTeamworkCli(process.argv.slice(3)))
    .then(
      (code) => process.exit(code),
      (error) => {
        process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
        process.exit(3)
      },
    )
} else if (process.argv[2] === 'runtime') {
  import('./runtime/cli')
    .then(({ runRuntimeCli }) => process.exit(runRuntimeCli(process.argv.slice(3))))
    .catch((error) => {
      process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
      process.exit(3)
    })
} else {
  import('./cli-installer')
}
