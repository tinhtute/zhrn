import { detect } from './detect'
import { RUNTIME_OPS, type RuntimeProfile } from './profile'

function usage(): string {
  return `usage: zhrn runtime detect [--json]

Detects the agent host (t3, claude-code, codex, pi) and terminal (rex, herdr) from
environment markers and prints the matched profiles' operations from runtimes.json.
exit: 0 ok (nothing matched is not an error), 2 usage, 3 internal error
`
}

function lines(label: string, profile: RuntimeProfile | undefined, none: string): string {
  if (profile === undefined) return `${label}: ${none}\n`
  return `${label}: ${profile.name} (${profile.kind})\n` + RUNTIME_OPS.map((op) => `  ${op}: ${profile.ops[op]}\n`).join('')
}

export function runRuntimeCli(args: string[], env: Record<string, string | undefined> = process.env): number {
  const [command, ...rest] = args
  if (command === '--help' || command === '-h') {
    process.stdout.write(usage())
    return 0
  }
  if (command !== 'detect') {
    process.stderr.write(command === undefined ? usage() : `error: unknown runtime command '${command}'\n${usage()}`)
    return 2
  }
  const json = rest.includes('--json')
  const unknown = rest.find((arg) => arg !== '--json')
  if (unknown !== undefined) {
    process.stderr.write(`error: unknown runtime detect argument '${unknown}'\n${usage()}`)
    return 2
  }
  const found = detect(env)
  if (json) process.stdout.write(`${JSON.stringify({ host: found.host ?? null, terminal: found.terminal ?? null }, null, 2)}\n`)
  else process.stdout.write(lines('host', found.host, 'unknown') + lines('terminal', found.terminal, 'none'))
  return 0
}
