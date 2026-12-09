import { beforeAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { MockTeamworkRuntime } from '../../../src/teamwork/mock'
import { PiTeamworkRuntime } from '../../../src/teamwork/pi'

const root = resolve(import.meta.dir, '..', '..', '..')
let piBin = ''

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-fake-pi-conformance-'))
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
      'first post-pickup turn',
      'post-pickup inspect',
      'final inspect',
    ])
  })

  test('passes against the Pi RPC protocol fixture without credentials', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-pi-conformance-cwd-'))
    const runtime = new PiTeamworkRuntime({ piBin, commandTimeoutMs: 2000 })
    const result = await runTeamworkConformance(runtime, { cwd })
    expect(result.evidence.map((entry) => entry.step)).toContain('first post-pickup turn')
    expect(result.ok).toBe(true)
  })
})
