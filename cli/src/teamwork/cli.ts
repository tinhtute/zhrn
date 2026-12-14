import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { runTeamworkConformance } from './conformance'
import { HerdrTeamworkRuntime, withPrivateHerdrServer } from './herdr'
import { MockTeamworkRuntime } from './mock'
import { PiTeamworkRuntime } from './pi'
import { RexTeamworkRuntime, withRexSignalCleanup } from './rex'
import type { TeamworkRuntime } from './types'

/** The --runtime values conformance accepts; tests/unit/runtime/registry.test.ts keeps them in step with runtimes.json. */
export const TEAMWORK_RUNTIMES = ['mock', 'pi', 'herdr', 'rex'] as const

const runtimeChoice = (separator: string): string => TEAMWORK_RUNTIMES.join(separator)
const runtimeList = (): string => `${TEAMWORK_RUNTIMES.slice(0, -1).join(', ')} or ${TEAMWORK_RUNTIMES[TEAMWORK_RUNTIMES.length - 1]}`

function usage(): string {
  return `usage: zhrn teamwork conformance --runtime ${runtimeChoice('|')} [--pi-bin <path>] [--herdr-bin <path>]
       [--rex-bin <path>] [--agent-cmd <path>] [--cwd <dir>]

Runs the runtime-conformance exercise and prints JSON evidence. herdr runs on a
server of its own under /tmp, never the owner's; rex gives each agent a session of
its own on the owner's rex server; --agent-cmd defaults to the stub agent.
exit: 0 ok, 1 conformance failure, 2 usage, 3 internal error
`
}

export async function runTeamworkCli(args: string[]): Promise<number> {
  const command = args[0]
  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(usage())
    return command === undefined ? 2 : 0
  }
  if (command !== 'conformance') {
    process.stderr.write(`error: unknown teamwork command '${command}'\n${usage()}`)
    return 2
  }

  let runtimeName = ''
  let piBin = 'pi'
  let herdrBin = 'herdr'
  let rexBin = 'rex'
  let agentCmd: string | undefined
  let cwd = process.cwd()
  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index]
    const value = args[index + 1]
    if ((arg === '--runtime' || arg === '--pi-bin' || arg === '--herdr-bin' || arg === '--rex-bin' || arg === '--agent-cmd' || arg === '--cwd') && (value === undefined || value.startsWith('--'))) {
      process.stderr.write(`error: ${arg} requires a value\n`)
      return 2
    }
    if (arg === '--runtime') runtimeName = value as string
    else if (arg === '--pi-bin') piBin = value as string
    else if (arg === '--herdr-bin') herdrBin = value as string
    else if (arg === '--rex-bin') rexBin = value as string
    else if (arg === '--agent-cmd') agentCmd = resolve(value as string)
    else if (arg === '--cwd') cwd = resolve(value as string)
    else {
      process.stderr.write(`error: unknown teamwork conformance argument '${arg}'\n`)
      return 2
    }
    index += 1
  }

  if (/[\\/]/.test(piBin)) piBin = resolve(piBin)
  if (/[\\/]/.test(herdrBin)) herdrBin = resolve(herdrBin)
  if (/[\\/]/.test(rexBin)) rexBin = resolve(rexBin)

  let runtime: TeamworkRuntime | undefined
  if (runtimeName === 'mock') runtime = new MockTeamworkRuntime()
  else if (runtimeName === 'pi') runtime = new PiTeamworkRuntime({ piBin })
  else if (runtimeName === 'rex') runtime = new RexTeamworkRuntime({ rexBin, ...(agentCmd === undefined ? {} : { agentCmd }) })
  else if (runtimeName !== 'herdr') {
    process.stderr.write(`error: --runtime must be ${runtimeList()}\n`)
    return 2
  }
  if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
    process.stderr.write(`error: --cwd is not a directory: ${cwd}\n`)
    return 2
  }

  try {
    const result =
      runtime === undefined
        ? await withPrivateHerdrServer({ herdrBin }, (env) =>
            runTeamworkConformance(new HerdrTeamworkRuntime({ herdrBin, env, ...(agentCmd === undefined ? {} : { agentCmd }) }), { cwd }),
          )
        : runtime instanceof RexTeamworkRuntime
          ? await withRexSignalCleanup(runtime, () => runTeamworkConformance(runtime, { cwd }))
          : await runTeamworkConformance(runtime, { cwd })
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return result.ok ? 0 : 1
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return 3
  }
}
