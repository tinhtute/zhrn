// Source extraction and mutation for the formal pilot (plan formal-gate, R10).
// Every helper fails loudly: an extract that comes back empty or a mutation that
// does not match exactly once throws SpecError, so a drifted source file reads
// as a spec error (exit 40), never as a pass or a violation.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Absolute path of cli/. */
export const CLI = join(import.meta.dir, '..', '..', '..')

export class SpecError extends Error {}

/** Reads a file given relative to cli/. */
export function readSource(rel: string): string {
  try {
    return readFileSync(join(CLI, rel), 'utf8')
  } catch (error) {
    throw new SpecError(`cannot read ${rel}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** The lines from the one line that starts with `start` up to, not including, the one that starts with `end`. */
export function section(rel: string, start: string, end: string): string {
  const lines = readSource(rel).split('\n')
  const from = lines.filter((l) => l.startsWith(start))
  const to = lines.filter((l) => l.startsWith(end))
  if (from.length !== 1 || to.length !== 1) throw new SpecError(`${rel}: section markers must each match one line (start ${from.length}, end ${to.length})`)
  const i = lines.indexOf(from[0] as string)
  const j = lines.indexOf(to[0] as string)
  if (j <= i + 1) throw new SpecError(`${rel}: section "${start}" is empty`)
  return lines.slice(i, j).join('\n')
}

const DECL = /^(?:export\s+)?(?:async\s+)?(?:function|const|let|type|interface)\s+([A-Za-z_$][\w$]*)\b/

/**
 * One top-level declaration by name: its first line, then every following line
 * that is indented, empty, or closes a bracket at column 0. zstack-cli's sources keep
 * this shape (prettier output), so a function ends at its column-0 `}`.
 */
export function decl(rel: string, name: string): string {
  const lines = readSource(rel).split('\n')
  const starts = lines.flatMap((l, i) => (DECL.exec(l)?.[1] === name ? [i] : []))
  if (starts.length !== 1) throw new SpecError(`${rel}: declaration ${name} must match one line, found ${starts.length}`)
  const i = starts[0] as number
  const out = [lines[i] as string]
  for (let k = i + 1; k < lines.length; k++) {
    const l = lines[k] as string
    if (l === '' || /^\s/.test(l) || /^[}\])]/.test(l)) out.push(l)
    else break
  }
  while (out.length > 1 && out[out.length - 1] === '') out.pop()
  return out.join('\n')
}

export type Mutation = readonly [from: string, to: string]

/** Applies each mutation; each `from` must occur exactly once in the text as it stands. */
export function mutate(text: string, mutations: readonly Mutation[], where: string): string {
  let out = text
  for (const [from, to] of mutations) {
    const count = out.split(from).length - 1
    if (count !== 1) throw new SpecError(`${where}: mutation ${JSON.stringify(from)} must match once, matched ${count}`)
    out = out.replace(from, () => to)
  }
  return out
}
