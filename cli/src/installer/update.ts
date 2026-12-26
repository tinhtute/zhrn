import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { executeTransaction, type Operation } from '../transaction/plan'
import { agentsBlockOf, AgentsMarkerError, applyAgentsBlock, canonicalAgentsBlock, embeddedAgentsBody, embeddedProjectTemplate, embeddedWorkflow, ensureLines, gitignoreWants, orphanBeginLine, sha256 } from '../projection/documents'
import { loadBaseManifest, serializeBaseManifest } from './manifest'
import { KIND_FILE, KIND_GITIGNORE, loadOwnershipWithLegacySeed, ORIGIN_CREATED, ORIGIN_PREEXISTING } from './ownership'
import { AGENTS_TARGET, assertDistinctOriginalNames, GITIGNORE_TARGET, MANIFEST_FILE, OWNERSHIP_FILE, PROJECT_TARGET, TOOL_NAME, WORKFLOW_TARGET } from './paths'
import { captureOriginalOperations, decideOrigins, hasOriginal, managedOriginalPaths, originalDestination } from './install'
import { assertMigratable, LegacyStateError, migrateAgentsText, migrateGitignore, pruneLegacyState, relocateOperations } from './legacy'
import { planRetirement, retiredLegacyPaths } from './retirement'
import { register } from './registry'
import { assertNoForeignHooks, hasRecordedHooks, isZhrnHook, PLAN_HOOKS, probeGit, recordHookHashes, writeHooks, type GitWiring, type HookHashes } from './consumer'

export class UpdateError extends Error {
  readonly output: string

  constructor(message: string, output = '') {
    super(message)
    this.name = 'UpdateError'
    this.output = output
  }
}

export interface UpdateResult {
  readonly output: string
  readonly operationsApplied: number
}

function bytes(content: string): Uint8Array {
  return new TextEncoder().encode(content)
}

function readIfExists(root: string, path: string): Uint8Array | undefined {
  const absolute = join(root, path)
  return existsSync(absolute) ? readFileSync(absolute) : undefined
}

function stateWriteFromBytes(path: string, content: string, sourceBytes: Uint8Array): Operation {
  return { type: 'write', path, content, expectedSha256: sha256(sourceBytes) }
}

function stateWrite(path: string, content: string, root: string): Operation {
  const absolute = join(root, path)
  if (!existsSync(absolute)) return { type: 'write', path, content, expectAbsent: true }
  return { type: 'write', path, content, expectedSha256: sha256(readFileSync(absolute)) }
}

function simpleDiff(fromLabel: string, toLabel: string, from: string, to: string): string {
  const removed = from.split('\n').filter(Boolean).map((line) => `-${line}`).join('\n')
  const added = to.split('\n').filter(Boolean).map((line) => `+${line}`).join('\n')
  return `--- ${fromLabel}\n+++ ${toLabel}\n${removed}\n${added}\n`
}

function isSymlink(root: string, path: string): boolean {
  const parts = path.split('/')
  for (let index = 1; index <= parts.length; index++) {
    try {
      if (lstatSync(join(root, ...parts.slice(0, index))).isSymbolicLink()) return true
    } catch {
      return false
    }
  }
  return false
}

export function updateProject(inputRoot: string, version = '0.0.0-dev', force = false): UpdateResult {
  const root = resolve(inputRoot)
  let output = ''
  try {
    assertDistinctOriginalNames(managedOriginalPaths())
  } catch (error) {
    output += `refused    ${(error as Error).message}\n`
    throw new UpdateError((error as Error).message, output)
  }
  try {
    assertMigratable(root)
  } catch (error) {
    if (error instanceof LegacyStateError) {
      output += `refused    ${error.message}.\n`
      throw new UpdateError(error.message, output)
    }
    throw error
  }

  const previous = loadBaseManifest(root)
  const wantedBlock = canonicalAgentsBlock(embeddedAgentsBody)
  if (isSymlink(root, AGENTS_TARGET)) {
    output += `refused    ${AGENTS_TARGET}: managed path is a symlink; remove it or restore a regular file. Nothing was written.\n`
    throw new UpdateError(`${AGENTS_TARGET} is a symlink`, output)
  }
  const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
  const decodeManaged = (path: string, content: Uint8Array): string => {
    try {
      return utf8Decoder.decode(content)
    } catch {
      output += `refused    ${path}: file is not valid UTF-8; ${TOOL_NAME} will not rewrite it lossily. Convert it to UTF-8 or move ${TOOL_NAME}-managed text out, then rerun. Nothing was written.\n`
      throw new UpdateError(`${path} is not valid UTF-8`, output)
    }
  }
  const agentsCurrentBytes = readIfExists(root, AGENTS_TARGET)
  const agentsRawText = agentsCurrentBytes === undefined ? undefined : decodeManaged(AGENTS_TARGET, agentsCurrentBytes)
  const agentsMigrated = agentsRawText === undefined ? undefined : migrateAgentsText(agentsRawText)
  const agentsCurrentText = agentsMigrated?.text
  const orphanLine = agentsCurrentText === undefined ? undefined : orphanBeginLine(agentsCurrentText)
  if (orphanLine !== undefined) {
    const refusal = new AgentsMarkerError(orphanLine)
    output += `refused    ${refusal.message}\n`
    throw new UpdateError(refusal.message, output)
  }
  const currentBlock = agentsCurrentText === undefined ? undefined : agentsBlockOf(agentsCurrentText)?.replaceAll('\r\n', '\n')
  const recordedBlock = agentsMigrated?.legacyBlock?.replaceAll('\r\n', '\n') ?? currentBlock
  const recordedAgentsHash = previous.files.get(AGENTS_TARGET)
  if (!force && currentBlock !== undefined && recordedBlock !== undefined && recordedAgentsHash !== undefined && currentBlock !== wantedBlock && sha256(bytes(recordedBlock)) !== recordedAgentsHash) {
    output += `refused    ${AGENTS_TARGET}: the marked block was edited since ${TOOL_NAME} last wrote it\n\n`
    output += simpleDiff(`${AGENTS_TARGET} (on disk)`, `${AGENTS_TARGET} (this ${TOOL_NAME})`, currentBlock, wantedBlock)
    output += '\nMove local text outside the markers, or rerun with --force to replace the block. Nothing was written.\n'
    throw new UpdateError(`${AGENTS_TARGET} block edited by hand; rerun with --force to replace it`, output)
  }

  const gitignoreBytes = readIfExists(root, GITIGNORE_TARGET)
  const gitignoreCurrentText = gitignoreBytes === undefined ? undefined : decodeManaged(GITIGNORE_TARGET, gitignoreBytes)

  const currentBase = loadBaseManifest(root)
  const ledger = loadOwnershipWithLegacySeed(root, [WORKFLOW_TARGET, PROJECT_TARGET, ...retiredLegacyPaths], currentBase.files)
  const gitignoreMigrated = migrateGitignore(gitignoreCurrentText, ledger)
  const workflowBytes = readIfExists(root, WORKFLOW_TARGET)
  const workflowCurrent = !isSymlink(root, WORKFLOW_TARGET) && workflowBytes !== undefined && Buffer.compare(Buffer.from(workflowBytes), Buffer.from(bytes(embeddedWorkflow))) === 0
  // No row for WORKFLOW.md: the files are the consumer's, so their origins and bytes are saved as install saves them.
  const unmanaged = !currentBase.files.has(WORKFLOW_TARGET)
  const saves: Operation[] = []
  if (unmanaged) {
    const taken = hasOriginal(root, WORKFLOW_TARGET)
    if (taken && workflowBytes !== undefined && !workflowCurrent) {
      output += `refused    ${WORKFLOW_TARGET}: ${TOOL_NAME} has no record of this file, and ${originalDestination(WORKFLOW_TARGET)} already holds an original. Move ${WORKFLOW_TARGET} away, then rerun; uninstall will restore that original. Nothing was written.\n`
      throw new UpdateError(`${WORKFLOW_TARGET} would be lost: its original is already taken`, output)
    }
    decideOrigins(root, ledger)
    // A row left from before may be wrong; with an original saved, the file is the consumer's even when it is gone.
    ledger.set(KIND_FILE, WORKFLOW_TARGET, taken || workflowBytes !== undefined ? ORIGIN_PREEXISTING : ORIGIN_CREATED)
    // Unlike install, update creates neither of these.
    for (const path of [AGENTS_TARGET, GITIGNORE_TARGET]) if (!existsSync(join(root, path))) ledger.remove(KIND_FILE, path)
    if (gitignoreBytes === undefined) for (const want of gitignoreWants) ledger.remove(KIND_GITIGNORE, want)
    captureOriginalOperations(root, ledger, saves)
  }
  // Plan hooks an earlier install wrote are refreshed like the docs; a repo without them gets none here.
  const probed = probeGit(root)
  const hooks: { wiring: GitWiring; recorded: HookHashes } | undefined = probed !== undefined && (hasRecordedHooks(ledger) ||
    PLAN_HOOKS.some((name) => existsSync(join(probed.hooksDir, name)) && isZhrnHook(readFileSync(join(probed.hooksDir, name), 'utf8'))))
    ? { wiring: probed, recorded: assertNoForeignHooks(root, probed) }
    : undefined
  if (hooks !== undefined) recordHookHashes(ledger)
  const retirement = planRetirement(root, currentBase.files, ledger)
  const operations: Operation[] = [...saves, ...retirement.operations]
  const files = new Map(retirement.baseFiles)
  const planned: Array<[string, string]> = []

  if (!workflowCurrent) {
    operations.push(stateWrite(WORKFLOW_TARGET, embeddedWorkflow, root))
    planned.push(unmanaged && workflowBytes !== undefined ? [`${WORKFLOW_TARGET} (the old file is saved; uninstall gives it back)`, 'replaced'] : [WORKFLOW_TARGET, 'refreshed'])
  } else if (force) {
    operations.push(stateWrite(WORKFLOW_TARGET, embeddedWorkflow, root))
    planned.push([`${WORKFLOW_TARGET} (--force; bytes unchanged)`, 'rewritten'])
  }
  files.set(WORKFLOW_TARGET, sha256(bytes(embeddedWorkflow)))

  if (!existsSync(join(root, PROJECT_TARGET))) {
    operations.push({ type: 'write', path: PROJECT_TARGET, content: embeddedProjectTemplate, expectAbsent: true })
    files.set(PROJECT_TARGET, sha256(bytes(embeddedProjectTemplate)))
    planned.push([PROJECT_TARGET, 'installed'])
  } else if (unmanaged && !files.has(PROJECT_TARGET)) {
    files.set(PROJECT_TARGET, sha256(bytes(embeddedProjectTemplate)))
  }

  if (agentsCurrentText !== undefined) {
    const applied = applyAgentsBlock(agentsCurrentText, embeddedAgentsBody)
    if (applied.content !== agentsRawText) {
      operations.push(stateWriteFromBytes(AGENTS_TARGET, applied.content, agentsCurrentBytes as Uint8Array))
      planned.push([AGENTS_TARGET, currentBlock === undefined ? 'block appended' : agentsMigrated?.legacyBlock === undefined ? 'block refreshed' : 'block renamed'])
    }
    files.set(AGENTS_TARGET, sha256(bytes(wantedBlock)))
  }

  if (gitignoreCurrentText !== undefined && gitignoreMigrated !== undefined) {
    const next = ensureLines(gitignoreMigrated, gitignoreWants)
    if (next !== gitignoreCurrentText) {
      operations.push(stateWriteFromBytes(GITIGNORE_TARGET, next, gitignoreBytes as Uint8Array))
      planned.push([GITIGNORE_TARGET, '+ ignore entries re-asserted'])
    }
  }

  operations.push(stateWrite(OWNERSHIP_FILE, retirement.ledger.serialize(), root))
  operations.push(stateWrite(MANIFEST_FILE, serializeBaseManifest(version, new Date().toISOString(), files), root))

  const result = executeTransaction(root, relocateOperations(root, operations))
  pruneLegacyState(root)
  output += retirement.output
  if (hooks !== undefined) {
    for (const line of writeHooks(root, hooks.wiring, hooks.recorded).split('\n')) {
      if (line.length > 0 && !line.startsWith('current')) output += `${line}\n`
    }
  }
  planned.sort(([left], [right]) => left.localeCompare(right))
  for (const [path, note] of planned) output += `${note.padEnd(14)} ${path}\n`
  const registryWarning = register(root)
  if (registryWarning !== undefined) output += `warning    repo registry not updated: ${registryWarning}\n`
  output += 'update complete.\n'
  return { output, operationsApplied: result.operationsApplied }
}
