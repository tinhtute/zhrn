import { detect, DetectError, type Detection } from './detect'
import { RUNTIME_OPS, type RuntimeProfile } from './profile'

function lines(label: string, profile: RuntimeProfile | undefined, none: string): string {
  if (profile === undefined) return `${label}: ${none}\n`
  return `${label}: ${profile.name}\n` + RUNTIME_OPS.map((op) => `  ${op}: ${profile.ops[op]}\n`).join('')
}

/** `zstack-cli runtime detect [--json]`; resolves the exit code. */
export function runDetect(json: boolean): number {
  let found: Detection
  try {
    found = detect(process.env)
  } catch (error) {
    if (!(error instanceof DetectError)) throw error
    process.stderr.write(`error: ${error.message}\n`)
    return 2
  }
  const matched = { hosts: found.hosts, terminals: found.terminals }
  if (json) process.stdout.write(`${JSON.stringify({ host: found.host ?? null, terminal: found.terminal ?? null, matched }, null, 2)}\n`)
  else {
    const also = [...found.hosts, ...found.terminals].filter((name) => name !== found.host?.name && name !== found.terminal?.name)
    process.stdout.write(lines('host', found.host, 'unknown') + lines('terminal', found.terminal, 'none') + (also.length > 0 ? `also matched: ${also.join(', ')}\n` : ''))
  }
  return 0
}
