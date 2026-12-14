import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { loadProfiles } from '../../../src/runtime/profile'
import { TEAMWORK_RUNTIMES } from '../../../src/teamwork/cli'

const CLI = resolve(import.meta.dir, '../../../src/cli.ts')
/** A test double, not an agent host: it has no profile. */
const TEST_ONLY: readonly string[] = ['mock']

describe('runtime registry parity', () => {
  test('every kind: code profile is a registered --runtime value, and the reverse', () => {
    const code = loadProfiles().filter((profile) => profile.kind === 'code').map((profile) => profile.name).sort()
    const registered = ([...TEAMWORK_RUNTIMES] as string[]).filter((name) => !TEST_ONLY.includes(name)).sort()
    expect(registered).toEqual(code)
  })

  test('the conformance usage names exactly the registered runtimes', () => {
    const help = spawnSync('bun', [CLI, 'teamwork', '--help'], { encoding: 'utf8' })
    expect(help.stdout).toContain(`--runtime ${TEAMWORK_RUNTIMES.join('|')} `)
  })

  test('every registered runtime is dispatched: conformance gets past --runtime to the --cwd check', () => {
    for (const name of TEAMWORK_RUNTIMES) {
      const run = spawnSync('bun', [CLI, 'teamwork', 'conformance', '--runtime', name, '--cwd', '/nonexistent/zhrn-dispatch'], { encoding: 'utf8' })
      expect(run.stderr).toContain('--cwd is not a directory')
      expect(run.status).toBe(2)
    }
  })

  test('an unregistered runtime is a usage error naming the registered ones', () => {
    const run = spawnSync('bun', [CLI, 'teamwork', 'conformance', '--runtime', 'nope'], { encoding: 'utf8' })
    expect(run.status).toBe(2)
    expect(run.stderr).toContain('--runtime must be')
    for (const name of TEAMWORK_RUNTIMES) expect(run.stderr).toContain(name)
  })
})
