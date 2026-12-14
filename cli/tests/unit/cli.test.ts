import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, relative } from 'node:path'
import { routes } from '../../src/routes'
import { testEnv } from '../helpers'

const root = resolve(import.meta.dir, '..', '..')
const cli = join(root, 'src', 'cli.ts')

function run(args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', env: testEnv() })
}

describe('cli skeleton', () => {
  test('prints the version', () => {
    const result = run(['--version'])
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('zhrn version 0.0.0-dev\n')
  })

  test('help lists exactly the installer verbs', () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('zhrn install')
    expect(result.stdout).toContain('zhrn update')
    expect(result.stdout).toContain('zhrn uninstall')
    expect(result.stdout).not.toContain('orchestrate')
  })

  test('help names the check, git and pr subcommands', () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('\n  zhrn check risk|panel|proof|worktree [args]\n')
    expect(result.stdout).toContain('\n  zhrn git scan|group\n')
    expect(result.stdout).toContain('\n  zhrn pr state PR [PR...]\n')
    expect(result.stdout).toContain('\n  zhrn runtime detect [--json]\n')
    expect(result.stdout).toContain('see `zhrn check --help`')
  })

  test('uninstall rejects unknown arguments before resolving a repository', () => {
    const result = run(['uninstall', '--bogus'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("unknown uninstall argument '--bogus'")
  })

  test('unknown commands fail closed', () => {
    const result = run(['preflight'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("unknown command 'preflight'")
  })

  test('teamwork conformance mock prints JSON evidence', () => {
    const result = run(['teamwork', 'conformance', '--runtime', 'mock'])
    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout) as { ok: boolean; runtime: string; evidence: { step: string }[] }
    expect(parsed.ok).toBe(true)
    expect(parsed.runtime).toBe('mock')
    expect(parsed.evidence.map((entry) => entry.step)).toContain('first post-pickup turn')
  })



  test('teamwork conformance resolves a relative pi executable before changing cwd', () => {
    const binDir = mkdtempSync(join(tmpdir(), 'zhrn-pi-bin-'))
    const worktree = mkdtempSync(join(tmpdir(), 'zhrn-pi-worktree-'))
    try {
      const fixture = join(root, 'tests', 'fixtures', 'teamwork', 'fake-pi.ts')
      writeFileSync(join(binDir, 'pi'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fixture)} "$@"\n`)
      chmodSync(join(binDir, 'pi'), 0o755)
      const relativeBin = `./${relative(root, join(binDir, 'pi'))}`
      const result = run(['teamwork', 'conformance', '--runtime', 'pi', '--pi-bin', relativeBin, '--cwd', worktree])
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, runtime: 'pi' })
    } finally {
      rmSync(binDir, { recursive: true, force: true })
      rmSync(worktree, { recursive: true, force: true })
    }
  })
  test('teamwork conformance exits 1 with JSON evidence when the runtime fails', () => {
    const worktree = mkdtempSync(join(tmpdir(), 'zhrn-pi-fail-'))
    try {
      const result = run(['teamwork', 'conformance', '--runtime', 'pi', '--pi-bin', join(worktree, 'missing-pi'), '--cwd', worktree])
      expect(result.status).toBe(1)
      const parsed = JSON.parse(result.stdout) as { ok: boolean; evidence: { step: string }[] }
      expect(parsed.ok).toBe(false)
      expect(parsed.evidence.at(-1)?.step).toBe('failure')
    } finally {
      rmSync(worktree, { recursive: true, force: true })
    }
  })
  test('teamwork conformance rejects an unknown runtime', () => {
    const result = run(['teamwork', 'conformance', '--runtime', 'unknown'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('--runtime must be mock, pi, herdr or rex')
  })
})

describe('route metadata', () => {
  test('registers exactly the installer verbs', () => {
    expect(routes.map((route) => route.name)).toEqual(['install', 'update', 'uninstall'])
  })
})

test('package output is deterministic across independent temporary roots', () => {
  const result = spawnSync(process.execPath, [join(root, 'scripts', 'package.ts'), '--check'], {
    cwd: root,
    encoding: 'utf8',
  })
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('package output deterministic:')
})

test('release build does not enable Bun bytecode (ADR 0023 decision 6)', () => {
  const source = readFileSync(join(root, 'scripts', 'release.ts'), 'utf8')
  expect(source).toContain("'--compile'")
  const enabled = /['"]--bytecode['"]|bytecode\s*:/.test(source)
  expect(enabled, 'release.ts must not pass --bytecode (ADR 0023 decision 6)').toBe(false)
})
