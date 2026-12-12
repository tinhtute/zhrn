// `zhrn check <subcommand>`: loaded only when argv[2] is 'check', so the
// latency-gated `zhrn plan` path never pays for it (R9).

export const CHECK_HELP = `usage: zhrn check <command> [args]

  risk <base> <head>   print the mechanical risk facts of <base>...<head> as JSON

exit: 0 ok, 2 usage or git error
`

/** `zhrn check <argv>`; resolves the exit code. */
export async function runCheck(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  switch (command) {
    case 'risk': {
      const { runRisk } = await import('./risk')
      return runRisk(rest)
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
