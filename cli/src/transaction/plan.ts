import { createHash, randomUUID } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { hostname } from 'node:os'
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path'
import { LOCK_DIR, RECOVERY_DIR, STATE_DIR, TEMP_PREFIX } from '../installer/paths'

export type Operation =
  | {
      readonly type: 'write'
      readonly path: string
      readonly content: string | Uint8Array
      readonly expectedSha256?: string
      readonly expectAbsent?: boolean
      readonly mode?: number
    }
  | {
      readonly type: 'copy'
      readonly source: string
      readonly destination: string
      readonly expectedSha256?: string
      readonly expectAbsent?: boolean
    }
  | {
      readonly type: 'rename'
      readonly source: string
      readonly destination: string
    }
  | {
      readonly type: 'remove'
      readonly path: string
      readonly expectedSha256?: string
      readonly expectAbsent?: boolean
    }
  | {
      readonly type: 'mkdir'
      readonly path: string
    }

export interface TransactionResult {
  readonly transactionId: string
  readonly operationsApplied: number
}

export class TransactionError extends Error {
  readonly transactionId?: string

  constructor(message: string, transactionId?: string) {
    super(message)
    this.name = 'TransactionError'
    if (transactionId !== undefined) this.transactionId = transactionId
  }
}

/** The lock is held, or its holder cannot be shown to be dead: the caller refuses or waits. */
export class LockHeldError extends TransactionError {
  constructor(message: string) {
    super(message)
    this.name = 'LockHeldError'
  }
}

interface Backup {
  readonly operationIndex: number
  readonly target: string
  readonly existed: boolean
  readonly kind: 'file' | 'mkdir' | 'rename'
  readonly backupPath?: string
  readonly renameDestination?: string
  readonly mode?: number
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function normalizeRelative(path: string, label: string): string {
  if (path.length === 0) throw new TransactionError(`${label} must not be empty`)
  if (isAbsolute(path)) throw new TransactionError(`${label} must be relative: ${path}`)
  // "f" and "f/" name one entry: normalize keeps a trailing separator, so drop it here.
  let normalized = normalize(path)
  while (normalized.length > 1 && normalized.endsWith(sep)) normalized = normalized.slice(0, -1)
  if (normalized === '.' || normalized === '') throw new TransactionError(`${label} must name a file or directory`)
  if (normalized === '..' || normalized.startsWith(`..${sep}`) || normalized.includes(`${sep}..${sep}`)) {
    throw new TransactionError(`${label} escapes repository root: ${path}`)
  }
  return normalized
}

export function resolveInsideRoot(root: string, relativePath: string, label = 'path'): string {
  const normalized = normalizeRelative(relativePath, label)
  const resolvedRoot = resolve(root)
  const resolved = resolve(resolvedRoot, normalized)
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${sep}`)) {
    throw new TransactionError(`${label} escapes repository root: ${relativePath}`)
  }
  return resolved
}

function lexicalExists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
    throw error
  }
}

function assertNoSymlinkInPath(root: string, relativePath: string): void {
  const normalized = normalizeRelative(relativePath, 'path')
  const parts = normalized.split(sep)
  let current = resolve(root)
  for (const part of parts) {
    current = join(current, part)
    if (!lexicalExists(current)) continue
    if (lstatSync(current).isSymbolicLink()) {
      throw new TransactionError(`refusing symlink traversal at ${normalized}: ${part}`)
    }
  }
}

function targetPath(root: string, relativePath: string): string {
  assertNoSymlinkInPath(root, relativePath)
  return resolveInsideRoot(root, relativePath)
}

function operationTarget(operation: Operation): string {
  return operation.type === 'copy' || operation.type === 'rename' ? operation.destination : operation.path
}

function expectedState(operation: Operation): { sha256?: string; absent: boolean } {
  if ('expectedSha256' in operation && operation.expectedSha256 !== undefined) {
    if ('expectAbsent' in operation && operation.expectAbsent === true) {
      throw new TransactionError(`operation ${operation.type} cannot declare both expectedSha256 and expectAbsent`)
    }
    return { sha256: operation.expectedSha256, absent: false }
  }
  return { absent: 'expectAbsent' in operation && operation.expectAbsent === true }
}

function readIfFile(path: string): Uint8Array | undefined {
  if (!lexicalExists(path)) return undefined
  const stat = lstatSync(path)
  if (stat.isSymbolicLink()) throw new TransactionError(`refusing symlink target: ${path}`)
  if (!stat.isFile()) throw new TransactionError(`expected a file: ${path}`)
  return readFileSync(path)
}

function validateExpectation(root: string, operation: Operation, index: number): void {
  if (operation.type === 'mkdir' || operation.type === 'rename') return
  const relativeTarget = operationTarget(operation)
  const absoluteTarget = targetPath(root, relativeTarget)
  const state = expectedState(operation)
  const bytes = readIfFile(absoluteTarget)
  if (state.absent && bytes !== undefined) {
    throw new TransactionError(`operation ${index} expected absent but file exists: ${relativeTarget}`)
  }
  if (state.sha256 !== undefined) {
    if (bytes === undefined) throw new TransactionError(`operation ${index} expected existing file but it is absent: ${relativeTarget}`)
    const actual = sha256(bytes)
    if (actual !== state.sha256) {
      throw new TransactionError(`operation ${index} expected sha256 ${state.sha256} but found ${actual}: ${relativeTarget}`)
    }
  }
}

function validateOperation(root: string, operation: Operation, index: number): void {
  const relativeTarget = operationTarget(operation)
  targetPath(root, relativeTarget)
  if (operation.type === 'copy') {
    const source = targetPath(root, operation.source)
    const bytes = readIfFile(source)
    if (bytes === undefined) throw new TransactionError(`operation ${index} copy source is absent: ${operation.source}`)
  }
  if (operation.type === 'rename') {
    const source = targetPath(root, operation.source)
    const destination = targetPath(root, operation.destination)
    if (!lexicalExists(source)) throw new TransactionError(`operation ${index} rename source is absent: ${operation.source}`)
    if (lexicalExists(destination)) throw new TransactionError(`operation ${index} rename destination exists: ${operation.destination}`)
  }
  validateExpectation(root, operation, index)
}

function validatePlan(root: string, operations: readonly Operation[]): void {
  const seen = new Map<string, number>()
  operations.forEach((operation, index) => {
    validateOperation(root, operation, index)
    const target = normalizeRelative(operationTarget(operation), 'operation target')
    // Keyed by the resolved path, so every spelling of one target ("f", "f/", "./f") collides.
    const key = resolveInsideRoot(root, target, 'operation target')
    const previous = seen.get(key)
    if (previous !== undefined) {
      throw new TransactionError(`operations ${previous} and ${index} both target ${target}; split dependent mutations into separate transactions`)
    }
    seen.set(key, index)
  })
}

/**
 * mkdir -p that first appends to `created` every directory it is about to make,
 * outermost first, so a rollback can remove exactly those. They are recorded before
 * the call: a mkdir that fails half way has still made some of them.
 */
function makeDirs(path: string, created: string[]): void {
  const missing: string[] = []
  let current = path
  while (!lexicalExists(current)) {
    missing.unshift(current)
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  created.push(...missing)
  mkdirSync(path, { recursive: true })
}

function atomicWrite(path: string, content: string | Uint8Array, created: string[], mode?: number): void {
  makeDirs(dirname(path), created)
  const temporary = join(dirname(path), `${TEMP_PREFIX}${process.pid}-${randomUUID()}`)
  try {
    writeFileSync(temporary, content, mode === undefined ? {} : { mode })
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

function backupPath(recoveryDir: string, index: number): string {
  return join(recoveryDir, `backup-${index}`)
}

function backupTargets(root: string, operations: readonly Operation[], recoveryDir: string): Backup[] {
  const backups: Backup[] = []
  operations.forEach((operation, index) => {
    const relativeTarget = operationTarget(operation)
    const absoluteTarget = targetPath(root, relativeTarget)
    if (operation.type === 'mkdir') {
      backups.push({ operationIndex: index, target: absoluteTarget, existed: lexicalExists(absoluteTarget), kind: 'mkdir' })
      return
    }
    if (operation.type === 'rename') {
      backups.push({
        operationIndex: index,
        target: targetPath(root, operation.source),
        existed: true,
        kind: 'rename',
        renameDestination: absoluteTarget,
      })
      return
    }
    if (!lexicalExists(absoluteTarget)) {
      backups.push({ operationIndex: index, target: absoluteTarget, existed: false, kind: 'file' })
      return
    }
    const stat = lstatSync(absoluteTarget)
    if (!stat.isFile()) throw new TransactionError(`cannot back up non-file target: ${relativeTarget}`)
    const destination = backupPath(recoveryDir, index)
    copyFileSync(absoluteTarget, destination)
    backups.push({ operationIndex: index, target: absoluteTarget, existed: true, kind: 'file', backupPath: destination, mode: stat.mode })
  })
  return backups
}

/** Removes, innermost first, the directories one operation created; one that is no longer empty stays. */
function removeCreatedDirs(created: readonly string[], failures: string[]): void {
  for (const dir of [...created].reverse()) {
    try {
      rmdirSync(dir)
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) continue
      failures.push(`${dir}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

/**
 * Undoes the operations last to first. Each one's target is restored first and the
 * directories it created (`createdDirs[operationIndex]`) are removed right after, so an
 * earlier operation is undone against the tree it left behind.
 */
function restoreBackups(backups: readonly Backup[], createdDirs: readonly (readonly string[])[]): string[] {
  const failures: string[] = []
  for (const backup of [...backups].reverse()) {
    try {
      if (backup.kind === 'mkdir') {
        // Nothing to restore: the directories the mkdir made are in createdDirs.
      } else if (backup.kind === 'rename') {
        if (backup.renameDestination !== undefined && lexicalExists(backup.renameDestination)) {
          renameSync(backup.renameDestination, backup.target)
        }
      } else if (backup.existed) {
        if (backup.backupPath === undefined) throw new Error('missing backup path')
        copyFileSync(backup.backupPath, backup.target)
        if (backup.mode !== undefined) chmodSync(backup.target, backup.mode)
      } else if (lexicalExists(backup.target)) {
        unlinkSync(backup.target)
      }
    } catch (error) {
      failures.push(`${backup.target}: ${error instanceof Error ? error.message : String(error)}`)
    }
    removeCreatedDirs(createdDirs[backup.operationIndex] ?? [], failures)
  }
  return failures
}

function writeRecoveryEvidence(recoveryDir: string, evidence: unknown): void {
  try {
    writeFileSync(join(recoveryDir, 'recovery.json'), `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
  } catch {
    // Best effort only: the original transaction error is more important.
  }
}

// The lock is a directory made with one mkdir (the atomic test-and-set) that holds one
// entry whose NAME records the holder: owner.<pid>.<lock id>.<host tag>. The name is the
// record because it appears in one step; the JSON inside is for people.
const OWNER_NAME = /^owner\.([1-9][0-9]{0,9})\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([0-9a-f]{16})$/

function hostTag(host: string): string {
  return sha256(new TextEncoder().encode(host)).slice(0, 16)
}

/** The name of the entry a holder keeps inside its lock directory. */
export function lockOwnerName(id: string, pid: number = process.pid, host: string = hostname()): string {
  return `owner.${pid}.${id}.${hostTag(host)}`
}

/**
 * The owner entry of a lock whose holder is provably gone: the directory holds exactly
 * one well-formed entry, recorded on this host, and no process has its pid (ESRCH).
 * Everything else is undefined and the lock stays held: an empty or foreign-format
 * lock, another host's lock, a live pid, or a pid this user may not signal (EPERM).
 */
function deadOwner(lockDir: string): string | undefined {
  let entries: string[]
  try {
    entries = readdirSync(lockDir)
  } catch {
    return undefined
  }
  if (entries.length !== 1) return undefined
  const entry = entries[0] as string
  const match = OWNER_NAME.exec(entry)
  if (match === null || match[3] !== hostTag(hostname())) return undefined
  const pid = Number(match[1])
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) return undefined
  try {
    process.kill(pid, 0)
    return undefined
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH' ? entry : undefined
  }
}

function describeOwner(id: string): string {
  return `${JSON.stringify({ id, pid: process.pid, host: hostname(), at: new Date().toISOString() })}\n`
}

/**
 * Takes the lock or throws LockHeldError. A lock left by a dead process on this host is
 * taken over with one rename of its owner entry to this holder's name: of several
 * contenders only one rename finds the old name (the others get ENOENT and are
 * refused), and a lock taken meanwhile has another name, so a live lock is never taken.
 */
export function acquireLock(lockDir: string, id: string, label = 'repository mutation'): void {
  const held = (): LockHeldError => new LockHeldError(`${label} lock is already held: ${lockDir}`)
  const mine = join(lockDir, lockOwnerName(id))
  try {
    mkdirSync(dirname(lockDir), { recursive: true })
    mkdirSync(lockDir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const dead = deadOwner(lockDir)
    if (dead === undefined) throw held()
    try {
      renameSync(join(lockDir, dead), mine)
    } catch (renameError) {
      if ((renameError as NodeJS.ErrnoException).code === 'ENOENT') throw held()
      throw renameError
    }
    try {
      writeFileSync(mine, describeOwner(id), 'utf8')
    } catch {
      // The name already records this holder; the content is for people.
    }
    return
  }
  try {
    writeFileSync(mine, describeOwner(id), { encoding: 'utf8', flag: 'wx' })
  } catch (error) {
    // No owner entry was recorded: give the lock back instead of leaving one nobody can take over.
    releaseLock(lockDir, id)
    throw error
  }
}

export function releaseLock(lockDir: string, id: string): void {
  try {
    rmSync(join(lockDir, lockOwnerName(id)), { force: true })
    rmdirSync(lockDir)
  } catch {
    // Lock release is best-effort; never mask the transaction result.
  }
}

export function executeTransaction(root: string, operations: readonly Operation[]): TransactionResult {
  const resolvedRoot = resolve(root)
  const transactionId = randomUUID()
  const stateDir = join(resolvedRoot, STATE_DIR)
  const lockDir = join(resolvedRoot, LOCK_DIR)
  const recoveryDir = join(resolvedRoot, RECOVERY_DIR, transactionId)

  assertNoSymlinkInPath(resolvedRoot, STATE_DIR)
  assertNoSymlinkInPath(resolvedRoot, RECOVERY_DIR)
  const stateExistedBeforeLock = lexicalExists(stateDir)
  acquireLock(lockDir, transactionId)
  try {
    validatePlan(resolvedRoot, operations)
  } catch (error) {
    releaseLock(lockDir, transactionId)
    if (!stateExistedBeforeLock) {
      try {
        rmdirSync(stateDir)
      } catch {
        // Another writer may have populated it; preserving the state is safer.
      }
    }
    throw error
  }
  let mutationsStarted = false
  let backups: Backup[] = []
  const createdDirs: string[][] = operations.map(() => [])
  try {
    mkdirSync(recoveryDir, { recursive: true })
    backups = backupTargets(resolvedRoot, operations, recoveryDir)
    mutationsStarted = true

    operations.forEach((operation, index) => {
      const created = createdDirs[index] as string[]
      if (operation.type === 'write') {
        atomicWrite(targetPath(resolvedRoot, operation.path), operation.content, created, operation.mode)
      } else if (operation.type === 'copy') {
        atomicWrite(targetPath(resolvedRoot, operation.destination), readFileSync(targetPath(resolvedRoot, operation.source)), created)
      } else if (operation.type === 'remove') {
        rmSync(targetPath(resolvedRoot, operation.path), { force: true })
      } else if (operation.type === 'rename') {
        const destination = targetPath(resolvedRoot, operation.destination)
        makeDirs(dirname(destination), created)
        renameSync(targetPath(resolvedRoot, operation.source), destination)
      } else {
        makeDirs(targetPath(resolvedRoot, operation.path), created)
      }
    })

    rmSync(recoveryDir, { recursive: true, force: true })
    try {
      rmdirSync(dirname(recoveryDir))
    } catch {
      // Other recovery evidence remains; keep the directory.
    }
    return { transactionId, operationsApplied: operations.length }
  } catch (error) {
    const rollbackFailures = mutationsStarted ? restoreBackups(backups, createdDirs) : []
    const evidence = {
      transactionId,
      error: error instanceof Error ? error.message : String(error),
      rollback: rollbackFailures.length === 0 ? 'complete-or-not-needed' : 'failed',
      rollbackFailures,
      operations: operations.map((operation, index) => ({
        index,
        type: operation.type,
        path: operation.type === 'copy' || operation.type === 'rename' ? operation.destination : operation.path,
        source: operation.type === 'copy' || operation.type === 'rename' ? operation.source : undefined,
      })),
    }
    writeRecoveryEvidence(recoveryDir, evidence)
    const suffix = rollbackFailures.length > 0 ? `; rollback failures: ${rollbackFailures.join('; ')}` : '; recovery evidence recorded'
    throw new TransactionError(`${error instanceof Error ? error.message : String(error)}${suffix} in ${recoveryDir}`, transactionId)
  } finally {
    releaseLock(lockDir, transactionId)
  }
}
