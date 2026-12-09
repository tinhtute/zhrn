import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { MockTeamworkRuntime } from '../../../src/teamwork/mock'
import { PiTeamworkRuntime } from '../../../src/teamwork/pi'
import type { TeamworkAgentHandle, TeamworkMessageKind } from '../../../src/teamwork/types'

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
