// Replay helpers for the risk-facts goldens (cli/tests/fixtures/check/MANIFEST.md).
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

export const CLI_ROOT = resolve(import.meta.dir, '..', '..', '..')
export const CLI = join(CLI_ROOT, 'src', 'cli.ts')
export const FIXTURES = join(CLI_ROOT, 'tests', 'fixtures', 'check')

/** The one line `zstack-cli check risk` adds to the script's output (R3); parity drops it and nothing else. */
export const HITS_LINE = /^ {2}"hits": \[.*\],\n/m

export function dropHits(stdout: string): string {
  return stdout.replace(HITS_LINE, '')
}

/** The replay env: inherited env minus every GIT_* variable, plus the contract's fixed values and the case's own. */
export function replayEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('GIT_')) env[k] = v
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C', TZ: 'UTC', ...extra }
}

export function zhrnCheckRisk(args: string[], cwd: string, env: Record<string, string>) {
  const r = spawnSync(process.execPath, [CLI, 'check', 'risk', ...args], { cwd, env, encoding: 'utf8' })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}
