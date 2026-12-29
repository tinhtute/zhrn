import { createHash } from 'node:crypto'
import workflowText from '../../docs/embedded/WORKFLOW.md' with { type: 'text' }
import agentsText from '../../docs/embedded/AGENTS.md' with { type: 'text' }
import projectTemplateText from '../../docs/embedded/templates/project.identity.md' with { type: 'text' }
import { BLOCK_BEGIN, BLOCK_END, GITIGNORE_MARKER, STATE_IGNORE_LINE } from '../installer/paths'

export const embeddedWorkflow = workflowText
export const embeddedAgentsBody = agentsText
export const embeddedProjectTemplate = projectTemplateText

/** A string is hashed as its UTF-8 bytes. */
export function sha256(content: Uint8Array | string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function sameBytes(left: Uint8Array, right: Uint8Array | string): boolean {
  return Buffer.from(left).equals(typeof right === 'string' ? Buffer.from(right) : right)
}

export const gitignoreWants = [GITIGNORE_MARKER, STATE_IGNORE_LINE] as const

export function agentsSpan(content: string): { start: number; end: number } | undefined {
  const start = content.indexOf(BLOCK_BEGIN)
  if (start < 0) return undefined
  const endOffset = content.slice(start).indexOf(BLOCK_END)
  if (endOffset < 0) return undefined
  return { start, end: start + endOffset + BLOCK_END.length }
}

/** The 1-based line of a BEGIN marker with no END after it, or undefined when every BEGIN agentsSpan would take is closed. */
export function orphanBeginLine(content: string): number | undefined {
  const start = content.indexOf(BLOCK_BEGIN)
  if (start < 0 || content.indexOf(BLOCK_END, start) >= 0) return undefined
  return content.slice(0, start).split('\n').length
}

export class AgentsMarkerError extends Error {
  readonly line: number

  constructor(line: number) {
    super(`AGENTS.md line ${line} holds ${BLOCK_BEGIN} with no ${BLOCK_END} after it; add the END marker or remove the BEGIN line, then rerun. Nothing was written.`)
    this.name = 'AgentsMarkerError'
    this.line = line
  }
}

export function canonicalAgentsBlock(body: string): string {
  return `${BLOCK_BEGIN}\n${body.replace(/\n+$/, '')}\n${BLOCK_END}`
}

export function applyAgentsBlock(content: string, embeddedBody: string): { content: string; changed: boolean } {
  const orphan = orphanBeginLine(content)
  if (orphan !== undefined) throw new AgentsMarkerError(orphan)
  const wanted = canonicalAgentsBlock(embeddedBody)
  const span = agentsSpan(content)
  if (span) {
    if (content.slice(span.start, span.end) === wanted) return { content, changed: false }
    return { content: `${content.slice(0, span.start)}${wanted}${content.slice(span.end)}`, changed: true }
  }
  const prefix = content.length > 0 && !content.endsWith('\n') ? `${content}\n` : content
  return { content: `${prefix}\n${wanted}\n`, changed: true }
}

export function agentsBlockOf(content: string): string | undefined {
  const span = agentsSpan(content)
  return span ? content.slice(span.start, span.end) : undefined
}

export function normalizeBlockTail(block: string): string {
  return `${block.replace(/\n+$/, '')}\n`
}

export function containsLine(blob: string, want: string): boolean {
  return blob.split('\n').some((line) => line.trim() === want.trim())
}

export function ensureLines(blob: string, wants: readonly string[]): string {
  let output = blob
  for (const want of wants) {
    if (containsLine(output, want)) continue
    if (output.length > 0 && !output.endsWith('\n')) output += '\n'
    output += `${want}\n`
  }
  return output
}
