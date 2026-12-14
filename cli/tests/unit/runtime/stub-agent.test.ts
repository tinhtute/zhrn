import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const STUB = resolve(import.meta.dir, '../../fixtures/stub-agent')
const dirs: string[] = []

function run(cwd: string, session: string, input: string, arg?: string) {
  return spawnSync(STUB, arg === undefined ? [] : [arg], { cwd, input, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ZHRN_STUB_SESSION: session } })
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('stub-agent fixture', () => {
  test('each prompt is one turn, and the count survives a restart', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-stub-'))
    dirs.push(cwd)
    const first = run(cwd, 's1', 'steer one\n\nsteer two\n', 'start')
    expect(first.status).toBe(0)
    expect(first.stdout).toBe('turn 1: start\nturn 2: steer one\nturn 3: steer two\n')
    const again = run(cwd, 's1', 'after pickup')
    expect(again.status).toBe(0)
    expect(again.stdout).toBe('turn 4: after pickup\n')
    expect(readFileSync(join(cwd, '.zhrn-stub/s1.turns'), 'utf8').split('\n').filter(Boolean)).toHaveLength(4)
  })

  test('a bad or missing session id exits 2 without writing', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'zhrn-stub-'))
    dirs.push(cwd)
    const bad = run(cwd, '../x', '')
    expect(bad.status).toBe(2)
    expect(bad.stderr).toContain('bad session id')
    expect(spawnSync(STUB, [], { cwd, input: '', env: { PATH: process.env.PATH ?? '' } }).status).not.toBe(0)
  })
})
