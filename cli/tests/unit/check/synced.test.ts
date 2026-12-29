// `zstack-cli check formal --source ... --synced <digest>`: a hand-written model is refused once a file it restates changed.

import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CLI = join(import.meta.dir, '../../../src/cli.ts')
const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-synced-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function formal(...args: string[]): { code: number; out: string } {
  const r = Bun.spawnSync([process.execPath, CLI, 'check', 'formal', ...args], { cwd: dir, stdout: 'pipe', stderr: 'pipe' })
  return { code: r.exitCode ?? 1, out: r.stdout.toString() + r.stderr.toString() }
}
const put = (name: string, text: string): void => writeFileSync(join(dir, name), text)
/** The digest the wrapper prints for these sources. */
function digest(...sources: string[]): string {
  const out = formal(...sources.flatMap((s) => ['--source', s]), '--synced', '0'.repeat(64), '--', 'true').out
  return /--synced ([0-9a-f]{64})/.exec(out)![1]!
}

describe('zstack-cli check formal --source --synced', () => {
  test('passes on the digest it printed, and is stale with exit 40 after any source changes, without running the command', () => {
    put('a.ts', 'a\n')
    put('b.ts', 'b\n')
    const synced = ['--source', 'a.ts', '--source', 'b.ts', '--synced', digest('a.ts', 'b.ts')]
    expect(formal(...synced, '--', 'true').code).toBe(0)
    put('b.ts', 'b2\n')
    const got = formal(...synced, '--', 'touch', 'ran')
    expect(got.code).toBe(40)
    expect(got.out).toContain('formal: spec error (stale: a.ts, b.ts changed since the model was compared with it; compare again, then --synced ' + digest('a.ts', 'b.ts') + ')')
    expect(Bun.file(join(dir, 'ran')).size).toBe(0)
    put('b.ts', 'b\n')
    expect(formal(...synced, '--', 'true').code).toBe(0)
  })

  test('stale satisfies neither --expect', () => {
    put('a.ts', 'a\n')
    const old = ['--source', 'a.ts', '--synced', digest('a.ts')]
    expect(formal(...old, '--expect', 'violation', '--violation-exit', '1', '--', 'false').code).toBe(0)
    put('a.ts', 'c\n')
    expect(formal(...old, '--expect', 'pass', '--', 'true').code).toBe(1)
    expect(formal(...old, '--expect', 'violation', '--violation-exit', '1', '--', 'false').code).toBe(1)
  })

  test('the contents of two sources cannot be swapped, and a source that is gone is stale', () => {
    put('a.ts', '1\n')
    put('b.ts', '2\n')
    const synced = ['--source', 'a.ts', '--source', 'b.ts', '--synced', digest('a.ts', 'b.ts')]
    put('a.ts', '2\n')
    put('b.ts', '1\n')
    expect(formal(...synced, '--', 'true').code).toBe(40)
    const gone = formal('--source', 'gone.ts', '--synced', '0'.repeat(64), '--', 'true')
    expect(gone.code).toBe(40)
    expect(gone.out).toContain('cannot read the source gone.ts')
  })

  test('one option without the other, a repeated one or a bad digest is a usage error', () => {
    const hex = '0'.repeat(64)
    for (const args of [['--source', 'a.ts'], ['--synced', hex], ['--source', 'a.ts', '--synced', hex, '--synced', hex], ['--source', 'a.ts', '--source', 'a.ts', '--synced', hex], ['--source', 'a.ts', '--synced', 'abc'], ['--source', '', '--synced', hex]]) {
      expect(formal(...args, '--', 'true').code, args.join(' ')).toBe(2)
    }
  })
})
