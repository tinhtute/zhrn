import { describe, expect, test } from 'bun:test'
import { MockTeamworkRuntime } from '../../../src/teamwork/mock'
import type { TeamworkRuntime } from '../../../src/teamwork/types'

describe('TeamworkRuntime contract', () => {
  test('mock runtime covers spawn, send, inspect, stop and pickup', async () => {
    const runtime: TeamworkRuntime = new MockTeamworkRuntime()
    const agent = await runtime.spawn({ name: 'coordinator', cwd: '/tmp/program', prompt: 'start' })
    expect(agent.runtime).toBe('mock')
    expect((await runtime.inspect(agent)).state).toBe('idle')

    const sent = await runtime.send(agent, 'steer this', 'steer')
    expect(sent.accepted).toBe(true)
    expect(sent.disposition).toBe('queued')

    await runtime.stop(agent)
    expect((await runtime.inspect(agent)).state).toBe('stopped')
    await expect(runtime.send(agent, 'too late', 'prompt')).rejects.toThrow('stopped')

    const picked = await runtime.pickup(agent, 'recover from the plan Log')
    expect(picked.sessionId).toBe(agent.sessionId)
    expect((await runtime.inspect(picked)).state).toBe('idle')
  })
})
