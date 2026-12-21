import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { agentsBlockOf, canonicalAgentsBlock, embeddedAgentsBody } from '../../../src/projection/documents'

const repoRoot = resolve(import.meta.dir, '../../../..')

test('the committed AGENTS.md managed block equals the embedded projection', async () => {
  const proc = Bun.spawn(['git', 'show', 'HEAD:AGENTS.md'], { cwd: repoRoot, stdout: 'pipe', stderr: 'pipe' })
  const committed = await new Response(proc.stdout).text()
  expect(await proc.exited).toBe(0)
  expect(agentsBlockOf(committed)).toBe(canonicalAgentsBlock(embeddedAgentsBody))
})
