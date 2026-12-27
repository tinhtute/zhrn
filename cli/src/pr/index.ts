// `zhrn pr <subcommand>`: the shipping playbook's pull-request reads. Loaded only when
// argv[2] is 'pr', so the latency-gated `zhrn plan` path never pays for it.

export const PR_HELP = `usage: zhrn pr <command> [args]

  state PR [PR...]   one tab-separated row per PR: NUMBER STATE HEAD_SHA PASS FAIL PENDING UPDATED_AT
                     (or ARG ERROR MESSAGE); each check counts once, by its latest run
  may-merge PR --plan SLUG   prints the head's commit id when an agent may merge it without the owner's
                     label: at that head an independent full verdict, green CI, app verify and formal checks;
                     --fix, for the PR of a fix a run needed: the verdict and green CI

exit: 0 every row printed, or may merge; 1 any ERROR row, or refused; 2 usage
`

/** `zhrn pr <argv>`; resolves the exit code. */
export async function runPr(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  switch (command) {
    case 'state': {
      const { runPrState } = await import('./state')
      return runPrState(rest)
    }
    case 'may-merge': {
      const { runMayMerge } = await import('./may-merge')
      return runMayMerge(rest)
    }
    case '-h':
    case '--help':
      process.stdout.write(PR_HELP)
      return 0
    case undefined:
      process.stderr.write(PR_HELP)
      return 2
    default:
      process.stderr.write(`zhrn pr: unknown command '${command}'\n${PR_HELP}`)
      return 2
  }
}
