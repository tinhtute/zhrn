// `zhrn check <subcommand>`: loaded only when argv[2] is 'check', so the
// latency-gated `zhrn plan` path never pays for it (R9).

export const CHECK_HELP = `usage: zhrn check <command> [args]

  risk <base> <head>                  print the mechanical risk facts of <base>...<head> as JSON
  panel --base S --head S --budget N R...  merge check-panel reviewer reports into one verdict
  proof [-t SECONDS] -- <cmd>...      run each proof command via sh -c (default 300 s each)
  formal [--expect pass|violation] [-t SECONDS] -- <cmd> [args...]  run one checker, classify its outcome
  worktree <sha> | --remove <path>    create or remove a read-only verify worktree

exit: 0 ok, 1 a check failed or was refused, 2 usage or git error
formal exit: 0 pass, 10 violation, 20 inconclusive (timeout), 30 tool missing,
  40 spec error (any other non-zero, such as a parse error); with --expect, 0 on
  that outcome, else 1. A violation needs --violation-exit N or --violation-match
  REGEX (see zhrn check formal -h); --expect violation without one is a usage error
`

/** `zhrn check <argv>`; resolves the exit code. */
export async function runCheck(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  switch (command) {
    case 'risk': {
      const { runRisk } = await import('./risk')
      return runRisk(rest)
    }
    case 'panel': {
      const { runPanel } = await import('./panel')
      return runPanel(rest)
    }
    case 'proof': {
      const { runProof } = await import('./proof')
      return runProof(rest)
    }
    case 'formal': {
      const { runFormal } = await import('./formal')
      return runFormal(rest)
    }
    case 'worktree': {
      const { runWorktree } = await import('./worktree')
      return runWorktree(rest)
    }
    case '-h':
    case '--help':
      process.stdout.write(CHECK_HELP)
      return 0
    case undefined:
      process.stderr.write(CHECK_HELP)
      return 2
    default:
      process.stderr.write(`zhrn check: unknown command '${command}'\n${CHECK_HELP}`)
      return 2
  }
}
