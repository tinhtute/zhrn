import { runMerge } from './merge'
import { ALREADY_RUNNING, isPlanVerb, runVerb } from './verbs'
import { EXIT, PROOF_CLASSES, type PlanContext } from './types'

export const PLAN_HELP = `usage: zstack-cli plan <command> [--plan <slug>] [args]

  new <slug> --lane tiny|normal|high-risk
      a draft; or with phases, which also go into a draft or a locked plan, once:
      --phase <name> [--after <p1,p2>]
      --classes <${PROOF_CLASSES.join(',')}> --proof '<cmd>'... [--phase <name> ...]
  lock --until verified|pr|merged|live --decides <role> --accepts <role> --by <role>|agent [--confirm <hash>]
  answer goal yes|no --by <role>|agent [--confirm <hash>]
  answer deploy|accept yes|no --by <role> --sha <40hex|64hex>
  answer live --sha <40hex|64hex> --version-cmd '<prints the running commit>' -- '<check>'
  may-deploy --sha <40hex|64hex> [--onto <base ref>] [--version-cmd '<cmd>'] [--start]
  next | status
  gate <phase> --verdict APPROVED|APPROVE_WITH_REQUESTS|REQUEST_CHANGES
      --mode gate|full|bounded --judge independent|same-session --judge-model <id> [--sha <40hex|64hex>]
  amend <phase> --classes <c> --proof '<cmd>'...
  close
  abandon --reason '<text>'
  block | unblock <phase>
  migrate
  base
  log <phase>[/<task>] start|done|blocked|decision <text>
  baseline [--list] [-- <cmd>...]
  guard [--staged] | --range <base>..<head> [--no-proofs] | --trailer prepare|check <msgfile>
  merge %O %A %B %P

--plan <slug> is needed only when more than one plan is active.
exit: 0 ok, 1 refused, 2 usage, 3 internal or git error, ${ALREADY_RUNNING} may-deploy: already running, run the live check
`

/** `zstack-cli plan <argv>`; resolves the exit code. */
export async function runPlan(argv: string[]): Promise<number> {
  const ctx: PlanContext = {
    cwd: process.cwd(),
    env: process.env,
    stdout: (text) => void process.stdout.write(text),
    stderr: (text) => void process.stderr.write(text),
  }
  const [command, ...rest] = argv
  if (command === '--help' || command === '-h') {
    ctx.stdout(PLAN_HELP)
    return EXIT.OK
  }
  try {
    if (command !== undefined && isPlanVerb(command)) {
      return await runVerb(command, rest, ctx)
    }
    // Loaded only here: next, status and gate never pay for the guard.
    if (command === 'guard') return await (await import('./guard')).runGuard(rest, ctx)
    if (command === 'merge') {
      const [o, a, b, p] = rest
      if (rest.length !== 4 || o === undefined || a === undefined || b === undefined || p === undefined) {
        ctx.stderr('usage: zstack-cli plan merge %O %A %B %P\n')
        return EXIT.USAGE
      }
      return await runMerge(o, a, b, p)
    }
  } catch (error) {
    ctx.stderr(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return EXIT.INTERNAL
  }
  ctx.stderr(command === undefined ? PLAN_HELP : `usage: unknown plan command '${command}'\n${PLAN_HELP}`)
  return EXIT.USAGE
}
