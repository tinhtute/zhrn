// `zhrn git <subcommand>`: the git stage's staged-file checks. Loaded only when
// argv[2] is 'git', so the latency-gated `zhrn plan` path never pays for it.

export const GIT_HELP = `usage: zhrn git <command>

  scan    scan the staged files for secrets and risky filenames; prints file:line, never the value
  group   group the staged files into commit kinds (deps, config, test, docs, code)

exit: scan 0 clean, 1 hit; group 0; 2 usage or not a git repository; 3 the scan could not run;
      141 the reader closed stdout early
`

/** `zhrn git <argv>`; resolves the exit code. */
export async function runGit(argv: string[]): Promise<number> {
  const [command] = argv
  switch (command) {
    case 'scan': {
      const { runScan } = await import('./scan')
      return runScan()
    }
    case 'group': {
      const { runGroup } = await import('./group')
      return runGroup()
    }
    case '-h':
    case '--help':
      process.stdout.write(GIT_HELP)
      return 0
    case undefined:
      process.stderr.write(GIT_HELP)
      return 2
    default:
      process.stderr.write(`zhrn git: unknown command '${command}'\n${GIT_HELP}`)
      return 2
  }
}
