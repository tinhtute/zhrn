import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { MockTeamworkRuntime } from '../../../src/teamwork/mock'
import { PiTeamworkRuntime } from '../../../src/teamwork/pi'
import type { TeamworkAgentHandle, TeamworkMessageKind, TeamworkSendResult } from '../../../src/teamwork/types'

const root = resolve(import.meta.dir, '..', '..', '..')
let piBin = ''
const temps: string[] = []
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true })
})

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-fake-pi-conformance-'))
  temps.push(dir)
  piBin = join(dir, 'pi')
  const fixture = join(root, 'tests', 'fixtures', 'teamwork', 'fake-pi.ts')
  writeFileSync(piBin, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fixture)} "$@"\n`)
  chmodSync(piBin, 0o755)
})

describe('runTeamworkConformance', () => {
  test('passes against the deterministic mock runtime', async () => {
    const result = await runTeamworkConformance(new MockTeamworkRuntime(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(true)
    expect(result.evidence.map((entry) => entry.step)).toEqual([
      'spawn',
      'initial inspect',
      'steering',
      'stopped inspect',
      'stopped send rejected',
      'recovered by pickup',
      'final inspect',
      'first post-pickup turn',
    ])
  })

  test('passes against the Pi RPC protocol fixture without credentials', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-conformance-cwd-'))
    temps.push(cwd)
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const result = await runTeamworkConformance(runtime, { cwd })
    expect(result.evidence.map((entry) => entry.step)).toContain('first post-pickup turn')
    expect(result.ok).toBe(true)
  })


  test('waits for queued steering to persist before stopping', async () => {
    class DelayedSteering extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        if (kind !== 'steer') return await super.send(handle, message, kind)
        const record = (this as unknown as { records: Map<string, { transcript: string[] }> }).records.get(handle.sessionId)
        setTimeout(() => record?.transcript.push(`steer: ${message}`), 5)
        return { accepted: true, disposition: 'queued' }
      }
    }
    const result = await runTeamworkConformance(new DelayedSteering(), { cwd: '/tmp/program', turnTimeoutMs: 500 })
    expect(result.ok).toBe(true)
    expect(result.evidence.find((entry) => entry.step === 'steering')?.detail).toBe('queued turns=2')
  })

  test('does not expect a user turn when the runtime reports steering handled', async () => {
    class HandledSteering extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        if (kind !== 'steer') return await super.send(handle, message, kind)
        return { accepted: true, disposition: 'handled' }
      }
    }
    const result = await runTeamworkConformance(new HandledSteering(), { cwd: '/tmp/program', turnTimeoutMs: 500 })
    expect(result.ok).toBe(true)
  })

  test('fails when pickup flips state but never delivers its prompt', async () => {
    class DroppingPickup extends MockTeamworkRuntime {
      override async pickup(handle: TeamworkAgentHandle): Promise<TeamworkAgentHandle> {
        // Restart without the recovery turn: the defect the first-post-pickup-turn step must catch.
        ;(this as unknown as { records: Map<string, { state: string }> }).records.get(handle.sessionId)!.state = 'idle'
        return { ...handle }
      }
    }
    const result = await runTeamworkConformance(new DroppingPickup(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toContain('first post-pickup turn')
  })

  test('fails when a refused send after stop is persisted and pickup drops its prompt', async () => {
    class LeakyStop extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        const record = (this as unknown as { records: Map<string, { state: string; transcript: string[] }> }).records.get(handle.sessionId)!
        if (record.state === 'stopped') {
          record.transcript.push(`${kind}: ${message}`)
          throw new Error(`mock agent ${handle.sessionId} is stopped; use pickup`)
        }
        return await super.send(handle, message, kind)
      }
      override async pickup(handle: TeamworkAgentHandle): Promise<TeamworkAgentHandle> {
        ;(this as unknown as { records: Map<string, { state: string }> }).records.get(handle.sessionId)!.state = 'idle'
        return { ...handle }
      }
    }
    const result = await runTeamworkConformance(new LeakyStop(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('first post-pickup turn: expected at least 4 persisted turns, got 3')
  })

  test('reports the post-steering count it checks and marks handled steering as unobserved', async () => {
    const result = await runTeamworkConformance(new MockTeamworkRuntime(), { cwd: '/tmp/program' })
    expect(result.evidence.find((entry) => entry.step === 'first post-pickup turn')?.detail).toBe('persisted turns 2 -> 3')
    class HandledSteering extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        if (kind !== 'steer') return await super.send(handle, message, kind)
        return { accepted: true, disposition: 'handled' }
      }
    }
    const handled = await runTeamworkConformance(new HandledSteering(), { cwd: '/tmp/program' })
    expect(handled.evidence.find((entry) => entry.step === 'steering')?.detail).toBe('handled turns=1 (persistence not observed)')
  })

  test('fails when a late spawn prompt would stand in for a dropped steer', async () => {
    class LateSpawnDroppedSteer extends MockTeamworkRuntime {
      override async spawn(spec: Parameters<MockTeamworkRuntime['spawn']>[0]): Promise<TeamworkAgentHandle> {
        const handle = await super.spawn(spec)
        const record = (this as unknown as { records: Map<string, { transcript: string[] }> }).records.get(handle.sessionId)!
        const prompt = record.transcript.pop() as string
        setTimeout(() => record.transcript.push(prompt), 5)
        return handle
      }
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        if (kind === 'steer') return { accepted: true, disposition: 'queued' }
        return await super.send(handle, message, kind)
      }
    }
    const result = await runTeamworkConformance(new LateSpawnDroppedSteer(), { cwd: '/tmp/program', turnTimeoutMs: 200 })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('steering: expected at least 2 persisted turns, got 1')
  })

  test('fails when a runtime splits a spawn prompt with line breaks into several turns', async () => {
    class SplittingSpawn extends MockTeamworkRuntime {
      override async spawn(spec: Parameters<MockTeamworkRuntime['spawn']>[0]): Promise<TeamworkAgentHandle> {
        const handle = await super.spawn(spec)
        const record = (this as unknown as { records: Map<string, { transcript: string[] }> }).records.get(handle.sessionId)!
        record.transcript.splice(0, 1, ...spec.prompt.split(/\r\n|\r|\n/).filter((line) => line.length > 0))
        return handle
      }
    }
    const result = await runTeamworkConformance(new SplittingSpawn(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('initial inspect: a spawn prompt with line breaks and control characters must persist exactly 1 turn, got 2')
  })

  test('fails when a control character in a steer kills the agent', async () => {
    class KilledByCtrlC extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        const result = await super.send(handle, message, kind)
        if (message.includes('\u0003')) (this as unknown as { records: Map<string, unknown> }).records.delete(handle.sessionId)
        return result
      }
    }
    const result = await runTeamworkConformance(new KilledByCtrlC(), { cwd: '/tmp/program', turnTimeoutMs: 200 })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('steering: expected state idle|running, got missing')
  })

  test('fails when a runtime splits a steer with line breaks into several turns', async () => {
    class SplittingSteer extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        let result: TeamworkSendResult = { accepted: true, disposition: 'queued' }
        for (const line of message.split(/\r\n|\r|\n/).filter((part) => part.length > 0)) result = await super.send(handle, line, kind)
        return result
      }
    }
    const result = await runTeamworkConformance(new SplittingSteer(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('steering: a steer with line breaks and control characters must persist exactly 1 turn, got 2')
  })

  test('waits for a split-off fragment of the spawn prompt that persists late', async () => {
    class LateSplitSpawn extends MockTeamworkRuntime {
      override async spawn(spec: Parameters<MockTeamworkRuntime['spawn']>[0]): Promise<TeamworkAgentHandle> {
        const handle = await super.spawn(spec)
        const record = (this as unknown as { records: Map<string, { transcript: string[] }> }).records.get(handle.sessionId)!
        const [first, ...later] = spec.prompt.split(/\r\n|\r|\n/).filter((line) => line.length > 0)
        record.transcript.splice(0, 1, first as string)
        setTimeout(() => record.transcript.push(...later), 100)
        return handle
      }
    }
    const result = await runTeamworkConformance(new LateSplitSpawn(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('initial inspect: a spawn prompt with line breaks and control characters must persist exactly 1 turn, got 2')
  })

  test('waits for a split-off fragment of the steer that persists late', async () => {
    class LateSplitSteer extends MockTeamworkRuntime {
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
        const [first, ...later] = message.split(/\r\n|\r|\n/).filter((part) => part.length > 0)
        const result = await super.send(handle, first as string, kind)
        setTimeout(() => void Promise.all(later.map((line) => super.send(handle, line, kind))), 100)
        return result
      }
    }
    const result = await runTeamworkConformance(new LateSplitSteer(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('steering: a steer with line breaks and control characters must persist exactly 1 turn, got 2')
  })

  test('fails when a send after stop errors for a reason other than the pickup refusal', async () => {
    class CrashingSend extends MockTeamworkRuntime {
      private stoppedOnce = false
      override async stop(handle: TeamworkAgentHandle): Promise<void> {
        this.stoppedOnce = true
        await super.stop(handle)
      }
      override async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind) {
        if (this.stoppedOnce) throw new Error('transport timed out')
        return await super.send(handle, message, kind)
      }
    }
    const result = await runTeamworkConformance(new CrashingSend(), { cwd: '/tmp/program' })
    expect(result.ok).toBe(false)
    expect(result.evidence.at(-1)?.detail).toBe('transport timed out')
  })
})
