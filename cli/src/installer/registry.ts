import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { REGISTRY_DIR } from './paths'
import { LEGACY_REGISTRY_DIR } from './legacy'
import { acquireLock, LockHeldError, releaseLock } from '../transaction/plan'

/** How long register and unregister wait for another run's registry lock before reporting it. */
export const REGISTRY_LOCK_WAIT_MS = 5000

function configHome(): string {
  const home = process.env.XDG_CONFIG_HOME || join(process.env.HOME ?? '', '.config')
  if (!home) throw new Error('cannot determine the home directory')
  return home
}

export function registryPath(): string {
  return join(configHome(), REGISTRY_DIR, 'repos')
}

export function legacyRegistryPath(): string {
  return join(configHome(), LEGACY_REGISTRY_DIR, 'repos')
}

function readRows(path: string): string[] {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean)
}

export function canonicalRoot(root: string): string {
  try {
    return realpathSync(root)
  } catch {
    return resolve(root)
  }
}

function writeAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = join(dirname(path), `.repos-${process.pid}-${randomUUID()}`)
  try {
    writeFileSync(temporary, content, 'utf8')
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/**
 * Runs one read-modify-write of the per-user registry under its lock (a directory
 * beside the registry, the mechanism of the repository mutation lock), so two runs in
 * different repositories cannot overwrite each other's row. A held lock is waited for
 * up to waitMs; a lock left by a dead process on this host is taken over.
 */
function withRegistryLock<T>(waitMs: number, action: () => T): T {
  const lockDir = `${registryPath()}.lock`
  const id = randomUUID()
  const deadline = Date.now() + waitMs
  for (;;) {
    try {
      acquireLock(lockDir, id, 'repo registry')
      break
    } catch (error) {
      if (!(error instanceof LockHeldError) || Date.now() >= deadline) throw error
      sleepSync(2 + Math.floor(Math.random() * 6))
    }
  }
  try {
    return action()
  } finally {
    releaseLock(lockDir, id)
  }
}

// Read-only: a legacy registry that has not been moved yet still counts.
export function registered(): string[] {
  return [...new Set([...readRows(registryPath()), ...readRows(legacyRegistryPath())])]
}

/** Folds the pre-rename registry into the current one; runs before any registry write. */
export function moveLegacyRegistry(waitMs: number = REGISTRY_LOCK_WAIT_MS): void {
  if (!existsSync(legacyRegistryPath())) return
  withRegistryLock(waitMs, foldLegacyRegistry)
}

/** Call with the registry lock held. */
function foldLegacyRegistry(): void {
  const legacy = legacyRegistryPath()
  if (!existsSync(legacy)) return
  writeRegistry(registered())
  unlinkSync(legacy)
  try {
    rmdirSync(dirname(legacy))
  } catch {
    // Other files live there; leave the directory.
  }
}

function writeRegistry(roots: readonly string[]): void {
  writeAtomic(registryPath(), roots.length === 0 ? '' : `${roots.join('\n')}\n`)
}

export function register(root: string, waitMs: number = REGISTRY_LOCK_WAIT_MS): string | undefined {
  try {
    const canonical = canonicalRoot(root)
    withRegistryLock(waitMs, () => {
      foldLegacyRegistry()
      const roots = registered()
      if (!roots.includes(canonical)) writeRegistry([...roots, canonical])
    })
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

export function unregister(root: string, waitMs: number = REGISTRY_LOCK_WAIT_MS): string | undefined {
  try {
    // No registry at all: nothing to remove, and no directory to create for a lock.
    if (!existsSync(registryPath()) && !existsSync(legacyRegistryPath())) return undefined
    const canonical = canonicalRoot(root)
    withRegistryLock(waitMs, () => {
      foldLegacyRegistry()
      const roots = registered()
      const kept = roots.filter((candidate) => candidate !== canonical)
      if (kept.length !== roots.length) writeRegistry(kept)
    })
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
