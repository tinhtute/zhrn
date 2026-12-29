import { afterAll, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { BLOCK_BEGIN, BLOCK_END, ORIGINAL_DIR, originalFileNames } from '../../../src/installer/paths'
import { removeTempDirs, tempDir, testEnv } from '../../helpers'

afterAll(removeTempDirs)

const repoRoot = resolve(import.meta.dir, '..', '..', '..')
const cli = join(repoRoot, 'src', 'cli.ts')

function fixtureRoot(): string {
  return tempDir('zstack-cli-ts-update-test-')
}

function configHome(): string {
  return tempDir('zstack-cli-ts-config-')
}

function run(args: string[], config = configHome()) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: testEnv({ XDG_CONFIG_HOME: config }),
  })
}

function install(root: string, config = configHome()) {
  const result = run(['install', '--root', root], config)
  expect(result.status).toBe(0)
  return config
}

function snapshot(root: string, rel = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const name of readdirSync(join(root, rel)).sort()) {
    if (rel === '' && name === '.git') continue
    const path = rel === '' ? name : `${rel}/${name}`
    if (lstatSync(join(root, path)).isDirectory()) for (const [k, v] of snapshot(root, path)) out.set(k, v)
    else out.set(path, readFileSync(join(root, path), 'latin1'))
  }
  return out
}

function sha(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

function addManifestEntry(root: string, path: string, hash: string): void {
  const manifestPath = join(root, '.zhrn/base/manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { files: Array<{ path: string; sha256: string }> }
  manifest.files.push({ path, sha256: hash })
  writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`)
}

describe('update and check', () => {
  test('check is clean after install and update remains current', () => {
    const root = fixtureRoot()
    install(root)
    const check = run(['update', '--root', root, '--check'])
    expect(check.status).toBe(0)
    expect(check.stdout).toContain(`current  ${root}`)
    const update = run(['update', '--root', root])
    expect(update.stderr).toBe('')
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('update complete.')
  })

  test('check reports workflow drift read-only and update refreshes it', () => {
    const root = fixtureRoot()
    install(root)
    const workflow = join(root, '.monows', 'WORKFLOW.md')
    writeFileSync(workflow, 'edited\n')
    const check = run(['update', '--root', root, '--check'])
    expect(check.status).toBe(1)
    expect(check.stdout).toContain('stale    .monows/WORKFLOW.md')
    expect(readFileSync(workflow, 'utf8')).toBe('edited\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(readFileSync(workflow, 'utf8')).not.toBe('edited\n')
    // An installed file is zstack-cli's: an edit of it is no original.
    expect(update.stdout).toContain('refreshed      .monows/WORKFLOW.md\n')
    expect(existsSync(join(root, ORIGINAL_DIR, originalFileNames('.monows/WORKFLOW.md')[0]!))).toBe(false)
  })

  test('update saves a WORKFLOW.md zstack-cli does not manage, and uninstall gives it back', () => {
    for (const before of ['nothing', 'install and uninstall', 'an uninstall that kept PROJECT.md']) {
      const root = fixtureRoot()
      const config = configHome()
      const workflow = join(root, '.monows/WORKFLOW.md')
      mkdirSync(join(root, '.monows'))
      if (before !== 'nothing') {
        install(root, config)
        if (before.endsWith('PROJECT.md')) writeFileSync(join(root, '.monows/PROJECT.md'), 'edited\n')
        expect(run(['uninstall', '--root', root], config).status).toBe(0)
        expect(existsSync(workflow)).toBe(false)
        mkdirSync(join(root, '.monows'), { recursive: true })
      }
      writeFileSync(workflow, 'mine, no final newline')
      const update = run(['update', '--root', root], config)
      expect(update.status).toBe(0)
      expect(update.stdout).toContain('replaced       .monows/WORKFLOW.md (the old file is saved; uninstall gives it back)')
      expect(readFileSync(join(root, ORIGINAL_DIR, originalFileNames('.monows/WORKFLOW.md')[0]!), 'utf8')).toBe('mine, no final newline')
      expect(run(['update', '--root', root], config).stdout).not.toContain('WORKFLOW.md')
      expect(run(['uninstall', '--root', root], config).stdout).toContain('restored   .monows/WORKFLOW.md (pre-install original)')
      expect(readFileSync(workflow, 'utf8')).toBe('mine, no final newline')
    }
  })

  test('what update writes into a repository zstack-cli does not manage goes with uninstall, byte for byte', () => {
    for (const files of [{}, { 'AGENTS.md': '# Agents\n', '.gitignore': 'dist' }, { 'AGENTS.md': 'x', '.monows/PROJECT.md': 'mine\n', '.monows/WORKFLOW.md': '' }]) {
      const root = fixtureRoot()
      const config = configHome()
      mkdirSync(join(root, '.monows'))
      for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text)
      expect(run(['update', '--root', root], config).status).toBe(0)
      expect(run(['uninstall', '--root', root], config).stdout).toContain('nothing else was touched')
      expect(snapshot(root)).toEqual(new Map(Object.entries(files)))
    }
  })

  test('a file the user adds after that update is not taken for one zstack-cli created', () => {
    const root = fixtureRoot()
    const config = configHome()
    expect(run(['update', '--root', root], config).status).toBe(0)
    writeFileSync(join(root, 'AGENTS.md'), '# Agents\n')
    expect(run(['update', '--root', root], config).status).toBe(0)
    expect(run(['uninstall', '--root', root], config).status).toBe(0)
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('# Agents\n')
  })

  test('a WORKFLOW.md that update created goes with uninstall', () => {
    const root = fixtureRoot()
    const config = configHome()
    expect(run(['update', '--root', root], config).stdout).toContain('refreshed      .monows/WORKFLOW.md\n')
    expect(run(['uninstall', '--root', root], config).stdout).toContain('removed    .monows/WORKFLOW.md')
    expect(existsSync(join(root, '.monows/WORKFLOW.md'))).toBe(false)
  })

  test('update refuses an unmanaged WORKFLOW.md when another original is already saved, and writes nothing', () => {
    const root = fixtureRoot()
    const config = configHome()
    mkdirSync(join(root, '.monows'))
    writeFileSync(join(root, '.monows/WORKFLOW.md'), 'first\n')
    install(root, config)
    unlinkSync(join(root, '.zhrn/base/manifest.json'))
    writeFileSync(join(root, '.monows/WORKFLOW.md'), 'second\n')
    const before = snapshot(root)
    const update = run(['update', '--root', root, '--force'], config)
    expect(update.status).toBe(1)
    expect(update.stdout + update.stderr).toContain('already holds an original')
    expect(snapshot(root)).toEqual(before)
  })

  test('after a lost manifest update repairs the install when nothing can be lost, and uninstall restores the original', () => {
    for (const moved of [false, true]) {
      const root = fixtureRoot()
      const config = configHome()
      mkdirSync(join(root, '.monows'))
      writeFileSync(join(root, '.monows/WORKFLOW.md'), 'first\n')
      install(root, config)
      unlinkSync(join(root, '.zhrn/base/manifest.json'))
      if (moved) unlinkSync(join(root, '.monows/WORKFLOW.md'))
      expect(run(['update', '--root', root], config).status).toBe(0)
      expect(run(['uninstall', '--root', root], config).stdout).toContain('restored   .monows/WORKFLOW.md (pre-install original)')
      expect(readFileSync(join(root, '.monows/WORKFLOW.md'), 'utf8')).toBe('first\n')
    }
  })

  test('after a lost manifest a WORKFLOW.md the user wrote is saved, though the ledger says zstack-cli created it', () => {
    const root = fixtureRoot()
    const config = install(root)
    unlinkSync(join(root, '.zhrn/base/manifest.json'))
    writeFileSync(join(root, '.monows/WORKFLOW.md'), 'mine\n')
    expect(run(['update', '--root', root], config).status).toBe(0)
    expect(run(['uninstall', '--root', root], config).status).toBe(0)
    expect(readFileSync(join(root, '.monows/WORKFLOW.md'), 'utf8')).toBe('mine\n')
  })

  test('a .gitignore the user adds after that update keeps its lines', () => {
    const root = fixtureRoot()
    const config = configHome()
    expect(run(['update', '--root', root], config).status).toBe(0)
    writeFileSync(join(root, '.gitignore'), 'dist\n/.zhrn/\n')
    expect(run(['uninstall', '--root', root], config).status).toBe(0)
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toBe('dist\n/.zhrn/\n')
  })

  test('update leaves an identical workflow untouched and force says it rewrote it', () => {
    const root = fixtureRoot()
    const config = install(root)
    const path = join(root, '.monows/WORKFLOW.md')
    const before = statSync(path)
    const result = run(['update', '--root', root], config)
    expect(result.status).toBe(0)
    expect(result.stdout).not.toContain('refreshed')
    const after = statSync(path)
    expect(after.ino).toBe(before.ino)
    expect(after.mtimeMs).toBe(before.mtimeMs)
    const forced = run(['update', '--root', root, '--force'], config)
    expect(forced.status).toBe(0)
    expect(forced.stdout).toContain('rewritten      .monows/WORKFLOW.md (--force; bytes unchanged)')
    expect(statSync(path).ino).not.toBe(before.ino)
  })

  test('update never overwrites project-owned PROJECT.md', () => {
    const root = fixtureRoot()
    install(root)
    const project = join(root, '.monows', 'PROJECT.md')
    writeFileSync(project, '# Project\n\n## What is this project?\ncustom\n\n## Who is it for?\ncustom\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(readFileSync(project, 'utf8')).toContain('custom')
  })

  test('edited AGENTS block refuses without force and force replaces it', () => {
    const root = fixtureRoot()
    install(root)
    const agents = join(root, 'AGENTS.md')
    writeFileSync(agents, `${BLOCK_BEGIN}\nhand edit\n${BLOCK_END}\n`)
    const refused = run(['update', '--root', root])
    expect(refused.status).toBe(1)
    expect(refused.stdout).toContain('block was edited')
    expect(readFileSync(agents, 'utf8')).toContain('hand edit')
    const forced = run(['update', '--root', root, '--force'])
    expect(forced.status).toBe(0)
    expect(readFileSync(agents, 'utf8')).not.toContain('hand edit')
  })


  test('update refuses an AGENTS.md with an orphan BEGIN marker, with or without --force, and writes nothing', () => {
    const root = fixtureRoot()
    const config = install(root)
    writeFileSync(join(root, 'AGENTS.md'), '# Notes\n<!-- ZHRN:BEGIN -->\nmy own rules\n')
    const before = snapshot(root)
    for (const args of [['update', '--root', root], ['update', '--root', root, '--force']]) {
      const refused = run(args, config)
      expect(refused.status).toBe(1)
      expect(refused.stdout).toContain('AGENTS.md line 2')
      expect(refused.stdout).toContain('Nothing was written.')
      expect([...snapshot(root)]).toEqual([...before])
    }
  })

  test('AGENTS symlink refusal does not print external file content', () => {
    const root = fixtureRoot()
    install(root)
    const outside = join(fixtureRoot(), 'outside-agents.md')
    writeFileSync(outside, `${BLOCK_BEGIN}\nsecret external instructions\n${BLOCK_END}\n`)
    unlinkSync(join(root, 'AGENTS.md'))
    symlinkSync(outside, join(root, 'AGENTS.md'))
    const result = run(['update', '--root', root])
    expect(result.status).toBe(1)
    expect(result.stdout).not.toContain('secret external instructions')
    expect(result.stderr).not.toContain('secret external instructions')
    expect(result.stdout).toContain('managed path is a symlink')
  })

  test('update refuses a symlinked WORKFLOW.md even when its bytes are current', () => {
    const root = fixtureRoot()
    install(root)
    const target = join(root, '.monows/WORKFLOW.md')
    const outside = join(fixtureRoot(), 'outside-workflow.md')
    writeFileSync(outside, readFileSync(target))
    unlinkSync(target)
    symlinkSync(outside, target)
    const result = run(['update', '--root', root])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toContain('symlink')
  })

  test('update refuses a WORKFLOW.md behind a symlinked .monows directory', () => {
    const root = fixtureRoot()
    install(root)
    const outside = join(fixtureRoot(), 'outside-monows')
    renameSync(join(root, '.monows'), outside)
    symlinkSync(outside, join(root, '.monows'))
    const result = run(['update', '--root', root])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toContain('symlink')
  })

  test('update re-asserts missing managed gitignore lines', () => {
    const root = fixtureRoot()
    install(root)
    writeFileSync(join(root, '.gitignore'), 'node_modules\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toContain('/.zhrn/')
  })

  test('retires a proven created legacy procedure', () => {
    const root = fixtureRoot()
    install(root)
    mkdirSync(join(root, 'docs/playbooks'), { recursive: true })
    writeFileSync(join(root, 'docs/playbooks/check.md'), 'legacy\n')
    addManifestEntry(root, 'docs/playbooks/check.md', sha('legacy\n'))
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, `${readFileSync(ownershipPath, 'utf8')}file\tdocs/playbooks/check.md\tcreated_by_installer\n`)
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('docs/playbooks/check.md (legacy procedure retired)')
    expect(existsSync(join(root, 'docs/playbooks/check.md'))).toBe(false)
    expect(readFileSync(ownershipPath, 'utf8')).not.toContain('docs/playbooks/check.md')
  })


  test('conflicting legacy ownership rows are retained instead of deleted', () => {
    const root = fixtureRoot()
    install(root)
    mkdirSync(join(root, 'docs/playbooks'), { recursive: true })
    writeFileSync(join(root, 'docs/playbooks/check.md'), 'legacy\n')
    addManifestEntry(root, 'docs/playbooks/check.md', sha('legacy\n'))
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, `${readFileSync(ownershipPath, 'utf8')}file\tdocs/playbooks/check.md\tpreexisting\nfile\tdocs/playbooks/check.md\tcreated_by_installer\n`)
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('malformed or conflicting ownership')
    expect(existsSync(join(root, 'docs/playbooks/check.md'))).toBe(true)
  })


  test('conflicting original backups are retained instead of choosing one', () => {
    const root = fixtureRoot()
    install(root)
    mkdirSync(join(root, 'docs/playbooks'), { recursive: true })
    writeFileSync(join(root, 'docs/playbooks/check.md'), 'legacy\n')
    addManifestEntry(root, 'docs/playbooks/check.md', sha('legacy\n'))
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, `${readFileSync(ownershipPath, 'utf8')}file\tdocs/playbooks/check.md\tpreexisting\n`)
    const names = originalFileNames('docs/playbooks/check.md')
    mkdirSync(join(root, ORIGINAL_DIR), { recursive: true })
    writeFileSync(join(root, ORIGINAL_DIR, names[0] as string), 'original-one\n')
    writeFileSync(join(root, ORIGINAL_DIR, names[1] as string), 'original-two\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('conflicting saved originals')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('legacy\n')
    expect(existsSync(join(root, ORIGINAL_DIR, names[0] as string))).toBe(true)
    expect(existsSync(join(root, ORIGINAL_DIR, names[1] as string))).toBe(true)
  })


  test('update refuses invalid UTF-8 instead of corrupting gitignore bytes', () => {
    const root = fixtureRoot()
    install(root)
    writeFileSync(join(root, '.gitignore'), Buffer.from([0xff, 0x00, 0x61]))
    const before = readFileSync(join(root, '.gitignore'))
    const result = run(['update', '--root', root])
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('not valid UTF-8')
    expect(readFileSync(join(root, '.gitignore'))).toEqual(before)
  })


  test('a symlinked .gitignore refuses update and leaves its target unwritten', () => {
    const root = fixtureRoot()
    install(root)
    const outside = join(fixtureRoot(), 'outside-gitignore')
    writeFileSync(outside, 'consumer/\n')
    unlinkSync(join(root, '.gitignore'))
    symlinkSync(outside, join(root, '.gitignore'))
    const update = run(['update', '--root', root])
    expect(update.status).toBe(1)
    expect(readFileSync(outside, 'utf8')).toBe('consumer/\n')
  })

  test('check --all reads the registry without mutating it', () => {
    const root = fixtureRoot()
    const config = configHome()
    install(root, config)
    const before = readFileSync(join(config, 'zhrn/repos'), 'utf8')
    const result = run(['update', '--check', '--all'], config)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`current  ${root}`)
    expect(readFileSync(join(config, 'zhrn/repos'), 'utf8')).toBe(before)
  })


  function seedLegacy(root: string, content: string, rows: string): string {
    mkdirSync(join(root, 'docs/playbooks'), { recursive: true })
    writeFileSync(join(root, 'docs/playbooks/check.md'), content)
    addManifestEntry(root, 'docs/playbooks/check.md', sha('legacy\n'))
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, `${readFileSync(ownershipPath, 'utf8')}${rows}`)
    return ownershipPath
  }

  test('a ledger row with an extra field keeps the legacy file with the ownership warning', () => {
    const root = fixtureRoot()
    install(root)
    seedLegacy(root, 'legacy\n', 'file\tdocs/playbooks/check.md\tcreated_by_installer\nfile\tdocs/playbooks/check.md\tcreated_by_installer\textra\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('KEPT      docs/playbooks/check.md (malformed or conflicting ownership; provenance unknown)')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('legacy\n')
  })

  test('a ledger row with an unknown origin keeps the legacy file with the ownership warning', () => {
    const root = fixtureRoot()
    install(root)
    seedLegacy(root, 'legacy\n', 'file\tdocs/playbooks/check.md\tbogus\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('KEPT      docs/playbooks/check.md (malformed or conflicting ownership; provenance unknown)')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('legacy\n')
  })

  test('a ledger that is not valid UTF-8 refuses update before writing', () => {
    const root = fixtureRoot()
    install(root)
    mkdirSync(join(root, 'docs/playbooks'), { recursive: true })
    writeFileSync(join(root, 'docs/playbooks/check.md'), 'legacy\n')
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, Buffer.from([0x66, 0x69, 0x6c, 0x65, 0x09, 0xff, 0x0a]))
    writeFileSync(join(root, '.monows/WORKFLOW.md'), 'edited\n')
    const ledgerBefore = readFileSync(ownershipPath)
    const update = run(['update', '--root', root])
    expect(update.status).toBe(1)
    expect(update.stderr).toContain('not valid UTF-8')
    expect(readFileSync(ownershipPath)).toEqual(ledgerBefore)
    expect(readFileSync(join(root, '.monows/WORKFLOW.md'), 'utf8')).toBe('edited\n')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('legacy\n')
  })

  test('a symlinked legacy file is kept, not retired', () => {
    const root = fixtureRoot()
    install(root)
    const outside = join(fixtureRoot(), 'outside-check.md')
    writeFileSync(outside, 'legacy\n')
    const ownershipPath = seedLegacy(root, 'placeholder\n', 'file\tdocs/playbooks/check.md\tcreated_by_installer\n')
    unlinkSync(join(root, 'docs/playbooks/check.md'))
    symlinkSync(outside, join(root, 'docs/playbooks/check.md'))
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('KEPT      docs/playbooks/check.md (linked legacy path; retained with recovery)')
    expect(lstatSync(join(root, 'docs/playbooks/check.md')).isSymbolicLink()).toBe(true)
    expect(readFileSync(outside, 'utf8')).toBe('legacy\n')
    expect(readFileSync(ownershipPath, 'utf8')).toContain('file\tdocs/playbooks/check.md\tcreated_by_installer\n')
  })

  test('a legacy file behind a symlinked directory is kept, not retired', () => {
    const root = fixtureRoot()
    install(root)
    const outside = join(fixtureRoot(), 'outside-playbooks')
    mkdirSync(outside)
    writeFileSync(join(outside, 'check.md'), 'legacy\n')
    mkdirSync(join(root, 'docs'), { recursive: true })
    symlinkSync(outside, join(root, 'docs/playbooks'))
    addManifestEntry(root, 'docs/playbooks/check.md', sha('legacy\n'))
    const ownershipPath = join(root, '.zhrn/base/ownership.tsv')
    writeFileSync(ownershipPath, `${readFileSync(ownershipPath, 'utf8')}file\tdocs/playbooks/check.md\tcreated_by_installer\n`)
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('KEPT      docs/playbooks/check.md (linked legacy path; retained with recovery)')
    expect(lstatSync(join(root, 'docs/playbooks')).isSymbolicLink()).toBe(true)
    expect(readFileSync(join(outside, 'check.md'), 'utf8')).toBe('legacy\n')
  })

  test('an edited legacy file whose bytes differ from the recorded hash is kept', () => {
    const root = fixtureRoot()
    install(root)
    seedLegacy(root, 'edited legacy\n', 'file\tdocs/playbooks/check.md\tcreated_by_installer\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('KEPT      docs/playbooks/check.md (locally modified; retained with recovery)')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('edited legacy\n')
  })

  test('identical saved originals restore a preexisting legacy file', () => {
    const root = fixtureRoot()
    install(root)
    seedLegacy(root, 'legacy\n', 'file\tdocs/playbooks/check.md\tpreexisting\n')
    const names = originalFileNames('docs/playbooks/check.md')
    mkdirSync(join(root, ORIGINAL_DIR), { recursive: true })
    writeFileSync(join(root, ORIGINAL_DIR, names[0] as string), 'consumer original\n')
    writeFileSync(join(root, ORIGINAL_DIR, names[1] as string), 'consumer original\n')
    const update = run(['update', '--root', root])
    expect(update.status).toBe(0)
    expect(update.stdout).toContain('restored  docs/playbooks/check.md (legacy procedure retired)')
    expect(readFileSync(join(root, 'docs/playbooks/check.md'), 'utf8')).toBe('consumer original\n')
    expect(existsSync(join(root, ORIGINAL_DIR, names[0] as string))).toBe(false)
    expect(existsSync(join(root, ORIGINAL_DIR, names[1] as string))).toBe(false)
  })
})
