// The commit trailer "Plan: <slug> phase: <phase>" (plan zhrn-plan-state, R8).
// Pure text functions: guard.ts reads the staged plans and the message file.
// No guarantee depends on the trailer (Q8): it is the human-readable log.

import { endLine, isEndLine, recordTopic, serializeRecord } from './block'
import { phaseDone } from './model'
import { TRAILER_KEY, type Block, type Refusal } from './types'

export const CONVENTIONAL_TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'test', 'chore', 'perf', 'ci', 'build', 'revert'] as const
const CONVENTIONAL = new RegExp('^(' + CONVENTIONAL_TYPES.join('|') + ')(\\(.+\\))?!?: .+')
/** Subjects git writes by itself; the conventional check lets them through. */
const GIT_SUBJECT = /^(Merge |Revert "|fixup! |squash! |amend! )/
const SCISSORS = '# ------------------------ >8 ------------------------'

export interface PlanTrailer {
  slug: string
  phase: string
}

export function trailerLine(t: PlanTrailer): string {
  return TRAILER_KEY + ': ' + t.slug + ' phase: ' + t.phase
}

/**
 * The phase a commit of next over old is about: the phase or the ask of the last
 * record the commit adds ("close" or "abandon" for an end line), else "abandon" on an
 * abandoned plan, else the first phase not done, "goal" before there are phases.
 */
export function trailerPhase(old: Block | null, next: Block): string {
  const had = new Set(old === null ? [] : old.records.map((r) => serializeRecord(r)))
  const added = next.records.filter((r) => !had.has(serializeRecord(r)))
  const gates = added.filter((r) => r.kind !== 'p')
  const pick = gates.length > 0 ? gates[gates.length - 1] : old === null || old.phases.length === 0 ? undefined : added[added.length - 1]
  if (pick !== undefined) return isEndLine(pick) ? pick.kind : recordTopic(pick)
  // An abandoned plan may hold phases never done; none of them is open.
  if (endLine(next)?.kind === 'abandon') return 'abandon'
  const open = next.phases.find((p) => !phaseDone(next, p.name)) ?? next.phases[next.phases.length - 1]
  return open?.name ?? 'goal'
}

/** Message lines that count: everything above the scissors line, comment lines dropped. */
function contentLines(message: string): string[] {
  const out: string[] = []
  for (const line of message.split('\n')) {
    if (line === SCISSORS) break
    if (!line.startsWith('#')) out.push(line.replace(/\r$/, ''))
  }
  return out
}

/** The subject: the first non-blank content line. */
export function subjectOf(message: string): string {
  return contentLines(message).find((line) => line.trim() !== '') ?? ''
}

/** Reads the subject only: a conventional line deeper in the body does not count. */
export function isConventionalSubject(subject: string): boolean {
  return CONVENTIONAL.test(subject) || GIT_SUBJECT.test(subject)
}

/** The message with every missing trailer added below its last content line. */
export function prepareMessage(message: string, trailers: PlanTrailer[]): string {
  const lines = message.split('\n')
  const present = new Set(contentLines(message))
  const missing = [...new Set(trailers.map(trailerLine))].filter((line) => !present.has(line))
  if (missing.length === 0) return message
  let limit = lines.indexOf(SCISSORS)
  if (limit === -1) limit = lines.length
  let last = -1
  for (let i = 0; i < limit; i += 1) {
    const line = lines[i] ?? ''
    if (line.trim() !== '' && !line.startsWith('#')) last = i
  }
  const insert = last === -1 ? ['', '', ...missing] : (lines[last] ?? '').startsWith(TRAILER_KEY + ': ') ? missing : ['', ...missing]
  const tail = lines.slice(last + 1)
  if (tail.length === 0 || (tail.length === 1 && tail[0] === '')) return [...lines.slice(0, last + 1), ...insert, ''].join('\n')
  return [...lines.slice(0, last + 1), ...insert, ...tail].join('\n')
}

/** Refusals for a commit message, given the trailers the staged plans call for. */
export function checkMessage(message: string, trailers: PlanTrailer[]): Refusal[] {
  const refusals: Refusal[] = []
  const subject = subjectOf(message)
  if (!isConventionalSubject(subject)) {
    refusals.push({
      field: 'subject',
      rule: 'the first line must read type(scope): description, type one of ' + CONVENTIONAL_TYPES.join('|'),
      next: 'git commit -m "fix(scope): what changed"',
    })
  }
  const lines = contentLines(message)
  for (const t of trailers) {
    const want = trailerLine(t)
    if (lines.includes(want)) continue
    const other = lines.find((line) => line.startsWith(TRAILER_KEY + ': ' + t.slug + ' '))
    refusals.push({
      field: 'trailer',
      rule: other === undefined ? 'missing "' + want + '"' : '"' + other + '" does not match the staged block, which calls for "' + want + '"',
      next: 'git commit --trailer "' + want + '"',
    })
  }
  return refusals
}
