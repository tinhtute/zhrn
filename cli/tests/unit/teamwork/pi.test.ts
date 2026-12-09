import { beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PiTeamworkRuntime } from '../../../src/teamwork/pi'

const root = resolve(import.meta.dir, '..', '..', '..')
let piBin = ''

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-fake-pi-'))
  piBin = join(dir, 'pi')
  const fixture = join(root, 'tests', 'fixtures', 'teamwork', 'fake-pi.ts')
  writeFileSync(piBin, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fixture)} "$@"\n`)
  chmodSync(piBin, 0o755)
})

describe('PiTeamworkRuntime', () => {
  test('controls a pi JSONL RPC session without model credentials', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-cwd-'))
    const agent = await runtime.spawn({ name: 'coordinator', cwd, prompt: 'start', sessionId: 'fixture-session' })
    expect(agent.runtime).toBe('pi')
    expect(agent.pid).toBeNumber()

    expect((await runtime.inspect(agent)).state).toBe('idle')
    const sent = await runtime.send(agent, 'owner steering', 'steer')
    expect(sent).toEqual({ accepted: true, disposition: 'queued' })

    await runtime.stop(agent)
    expect((await runtime.inspect(agent)).state).toBe('stopped')
    await expect(runtime.send(agent, 'do not restart', 'prompt')).rejects.toThrow('stopped')
    await expect(runtime.send({ runtime: 'pi', name: 'never-spawned', cwd, sessionId: 'never-spawned' }, 'implicit resume', 'prompt')).rejects.toThrow('use pickup')

    const picked = await runtime.pickup(agent, 'recover from the plan Log')
    expect(picked.sessionId).toBe(agent.sessionId)
    expect((await runtime.inspect(picked)).state).toBe('idle')
    await runtime.stop(picked)
  })
})


describe('PiTeamworkRuntime pickup verification', () => {
  test('accepts pickup when Pi persisted a transformed user prompt', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-transformed-pickup-'))
    const agent = await runtime.spawn({ name: 'coordinator', cwd, prompt: 'transform:start', sessionId: 'transformed-session' })
    await runtime.stop(agent)
    const picked = await runtime.pickup(agent, 'recover')
    expect(picked.sessionId).toBe(agent.sessionId)
    await runtime.stop(picked)
  })
  test('rejects pickup when the restarted session has no prior entries', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-fresh-pickup-'))
    const agent = await runtime.spawn({ name: 'coordinator', cwd, prompt: 'start', sessionId: 'fresh-session' })
    await runtime.stop(agent)
    rmSync(join(cwd, '.fake-pi-state', 'fresh-session.json'), { force: true })
    await expect(runtime.pickup(agent, 'recover')).rejects.toThrow('did not restore prior session entries')
    expect((await runtime.inspect(agent)).state).toBe('stopped')
  })
})


describe('PiTeamworkRuntime launch failures', () => {
  test('rejects spawn instead of crashing when the pi executable is missing', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-missing-'))
    const runtime = new PiTeamworkRuntime({ piBin: join(cwd, 'missing-pi'), commandTimeoutMs: 500 })
    await expect(runtime.spawn({ name: 'missing', cwd, prompt: 'hello' })).rejects.toThrow('pi RPC process failed to launch')
  })
})
