import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { HerdrTeamworkRuntime, withPrivateHerdrServer } from '../../../src/teamwork/herdr'

const root = resolve(import.meta.dir, '..', '..', '..')
const FAKE = join(root, 'tests', 'fixtures', 'fake-herdr')
const CLI = join(root, 'src', 'cli.ts')
const dirs: string[] = []
const temp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('HerdrTeamworkRuntime', () => {
  test('passes conformance on a private server, which it stops and removes, and leaves no pane', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    let serverDir = ''
    const result = await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '', HERDR_SOCKET_PATH: '/owner/socket', HERDR_PANE_ID: 'w9:p9' } }, async (env) => {
      serverDir = env.XDG_CONFIG_HOME as string
      expect(serverDir.length).toBeLessThan(40)
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const conformance = await runTeamworkConformance(runtime, { cwd })
      expect(readdirSync(join(serverDir, 'fake-herdr', 'panes'))).toEqual([])
      expect(existsSync(join(serverDir, 'fake-herdr', 'leaked-socket'))).toBe(false)
      return conformance
    })
    expect(result.evidence.map((entry) => entry.step)).toEqual(['spawn', 'initial inspect', 'steering', 'stopped inspect', 'stopped send rejected', 'recovered by pickup', 'final inspect', 'first post-pickup turn'])
    expect(result.ok).toBe(true)
    expect(existsSync(serverDir)).toBe(false)
  })

  test('a stopped or never-spawned session refuses send and names pickup; an unsafe session id is refused', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start: a prompt with spaces & $symbols', sessionId: 'fixed-1' })
      expect(agent).toEqual({ runtime: 'herdr', name: 'worker', cwd, sessionId: 'fixed-1' })
      await runtime.stop(agent)
      expect((await runtime.inspect(agent)).state).toBe('stopped')
      await expect(runtime.send(agent, 'no restart', 'prompt')).rejects.toThrow('use pickup')
      const stranger = { runtime: 'herdr', name: 'x', cwd, sessionId: 'never' }
      expect((await runtime.inspect(stranger)).state).toBe('missing')
      await expect(runtime.send(stranger, 'hi', 'prompt')).rejects.toThrow('use pickup')
      await expect(runtime.spawn({ name: 'bad', cwd, prompt: 'p', sessionId: 'a b' })).rejects.toThrow('session id')
    })
  })

  test('zhrn teamwork conformance --runtime herdr runs on a private server', () => {
    const cwd = temp('zhrn-herdr-cli-')
    const run = spawnSync('bun', [CLI, 'teamwork', 'conformance', '--runtime', 'herdr', '--herdr-bin', FAKE, '--cwd', cwd], { encoding: 'utf8' })
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect((JSON.parse(run.stdout) as { ok: boolean; runtime: string }).runtime).toBe('herdr')
  })
})
