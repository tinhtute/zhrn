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


describe('PiTeamworkRuntime lifecycle guards', () => {
  test('refuses a second spawn of a live session instead of orphaning the first child', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-double-'))
    const agent = await runtime.spawn({ name: 'a', cwd, prompt: 'start', sessionId: 'double' })
    await expect(runtime.spawn({ name: 'a', cwd, prompt: 'again', sessionId: 'double' })).rejects.toThrow('already running')
    expect((await runtime.inspect(agent)).turns).toBe(1)
    await runtime.stop(agent)
    expect(() => process.kill(agent.pid as number, 0)).toThrow()
  })

  test('refuses spawn of a stopped session so recovery goes through pickup', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-respawn-'))
    const agent = await runtime.spawn({ name: 'a', cwd, prompt: 'start', sessionId: 'respawn' })
    await runtime.stop(agent)
    await expect(runtime.spawn({ name: 'a', cwd, prompt: 'again', sessionId: 'respawn' })).rejects.toThrow('use pickup')
    const picked = await runtime.pickup(agent, 'recover')
    expect(await runtime.inspect(picked)).toMatchObject({ state: 'idle', turns: 2 })
    await runtime.stop(picked)
  })

  test('rejects a session id Pi would refuse before launching anything', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-badid-'))
    await expect(runtime.spawn({ name: 'a', cwd, prompt: 'start', sessionId: '../escape' })).rejects.toThrow('pi session id')
  })

  test('reports running while Pi streams and idle after abort', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-running-'))
    const agent = await runtime.spawn({ name: 'a', cwd, prompt: 'hold: keep streaming', sessionId: 'running' })
    expect((await runtime.inspect(agent)).state).toBe('running')
    await runtime.stop(agent)
    expect((await runtime.inspect(agent)).state).toBe('stopped')
  })
})

describe('PiTeamworkRuntime command failures', () => {
  test('surfaces success:false, a timeout and a child exit as errors', async () => {
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 300 })
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-failures-'))
    const agent = await runtime.spawn({ name: 'a', cwd, prompt: 'start', sessionId: 'failures' })
    await expect(runtime.send(agent, 'fail: refuse', 'steer')).rejects.toThrow('failed: fixture refused')
    await expect(runtime.send(agent, 'silent: no answer', 'steer')).rejects.toThrow('timed out')
    await expect(runtime.send(agent, 'exit: crash', 'steer')).rejects.toThrow('pi RPC process exited')
    expect((await runtime.inspect(agent)).state).toBe('missing')
    await expect(runtime.send(agent, 'after crash', 'prompt')).rejects.toThrow('use pickup')
    const picked = await runtime.pickup(agent, 'recover')
    expect((await runtime.inspect(picked)).state).toBe('idle')
    await runtime.stop(picked)
  })
})

describe('PiTeamworkRuntime launch failures', () => {
  test('rejects spawn instead of crashing when the pi executable is missing', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-missing-'))
    const runtime = new PiTeamworkRuntime({ piBin: join(cwd, 'missing-pi'), commandTimeoutMs: 500 })
    await expect(runtime.spawn({ name: 'missing', cwd, prompt: 'hello' })).rejects.toThrow('pi RPC process failed to launch')
  })
})
