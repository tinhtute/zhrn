export type BaseFromLog =
  | { ok: true; sha: string; rc: number; lines: number }
  | { ok: false; reason: 'no-log' | 'no-baseline' }
  | { ok: false; reason: 'rc-above-255'; rc: number }

export const BASELINE = /\bbaseline: ([0-9a-f]{40}|[0-9a-f]{64})\b.*\brc=(\d+)\s*$/

/** Derives a plan block base from the `baseline:` decision lines of its `## Log` section. */
export function baseFromLog(text: string): BaseFromLog {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line === '## Log')
  if (start === -1) return { ok: false, reason: 'no-log' }

  const baselines: { sha: string; rc: number }[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break
    if (!line.startsWith('- ')) continue
    const match = BASELINE.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined) baselines.push({ sha: match[1], rc: Number(match[2]) })
  }
  const first = baselines[0]
  if (first === undefined) return { ok: false, reason: 'no-baseline' }

  const sameSha = baselines.filter((line) => line.sha === first.sha)
  const rc = sameSha.find((line) => line.rc !== 0)?.rc ?? 0
  if (rc > 255) return { ok: false, reason: 'rc-above-255', rc }
  return { ok: true, sha: first.sha, rc, lines: sameSha.length }
}

// ── zstack-cli plan baseline (R15): the pure halves of the retired baseline script ──
// The verb (argv, plan selection, running the commands, the locked write) lives
// in verbs.ts; this module stays import-free because guard.ts loads it.

/** POSIX [[:space:]]; JS \s also matches Unicode spaces, which awk and sed do not. */
const SPACE = '[ \\t\\n\\v\\f\\r]'
const GATE_HEADING = new RegExp(`^## Gate Commands${SPACE}*$`)
const BASH_FENCE = new RegExp(`^\`\`\`bash${SPACE}*$`)
const SKIPPED = new RegExp(`^${SPACE}*(#|$)`)
const BLANK = new RegExp(`^${SPACE}*$`)
const ACTIVE_PHASE = new RegExp(`^${SPACE}*- active_phase:[ \\t]*\`?([^\`${SPACE.slice(1, -1)}]+)\`?`)

/** awk's records: the text split on \n, without the empty field after a final \n. */
function records(text: string): string[] {
  const lines = text.split('\n')
  if (text.endsWith('\n')) lines.pop()
  return lines
}

/** The `## Gate Commands` ```bash block of AGENTS.md, comment and blank lines skipped (the script's awk, rule for rule). */
export function gateCommands(agents: string): string[] {
  const cmds: string[] = []
  let sec = false
  let on = false
  for (const line of records(agents)) {
    if (line.startsWith('## ')) {
      sec = GATE_HEADING.test(line)
      continue
    }
    if (sec && BASH_FENCE.test(line)) {
      on = true
      continue
    }
    if (on && line.startsWith('```')) break
    if (on && !SKIPPED.test(line)) cmds.push(line)
  }
  return cmds
}

/** The first line matching `- active_phase: <name>` (backticks stripped); `plan` when none or `none`. */
export function activePhase(plan: string): string {
  for (const line of records(plan)) {
    const phase = ACTIVE_PHASE.exec(line)?.[1]
    if (phase !== undefined) return phase === 'none' ? 'plan' : phase
  }
  return 'plan'
}

/** The 1-based line of a second `## Log` heading, or null when the plan has at most one. */
export function secondLogLine(plan: string): number | null {
  const all = records(plan)
  const second = all.indexOf('## Log', all.indexOf('## Log') + 1)
  return all.indexOf('## Log') !== -1 && second !== -1 ? second + 1 : null
}

/** The plan has a line that is exactly `## Log` (grep -qx). */
export function hasLog(plan: string): boolean {
  return records(plan).includes('## Log')
}

/** Where a line added to the `## Log` after offset `end` goes: past its last non-empty line (its heading when empty); null without one. */
export function logInsertion(text: string, end: number): { pos: number; newlineBefore: boolean } | null {
  let at: { pos: number; newlineBefore: boolean } | null = null
  let offset = end
  for (const line of text.slice(end).split('\n')) {
    const stop = offset + line.length
    if (at !== null && line !== '## Log' && line.startsWith('## ')) break
    if (line === '## Log' || (at !== null && line !== '')) at = { pos: Math.min(stop + 1, text.length), newlineBefore: stop === text.length }
    offset = stop + 1
  }
  return at
}

/** One Log line: `- <UTC> — <phase> — decision — baseline: <sha> <cmd> rc=<n>`, newline-terminated. */
export function baselineEntry(at: Date, phase: string, sha: string, cmd: string, rc: number): string {
  const utc = at.toISOString().replace(/\.\d{3}Z$/, 'Z')
  return `- ${utc} — ${phase} — decision — baseline: ${sha} ${cmd} rc=${rc}\n`
}

/**
 * Inserts entries at the end of `## Log`, before the next heading, keeping one
 * blank line: the script's awk, rule for rule. Blank lines inside the Log are
 * held and printed only before a later non-blank Log line, so trailing blanks
 * collapse to the one blank line before the next heading (none at the end of
 * the file). A plan with two `## Log` headings throws, naming the line of the second, and
 * returns nothing, so no caller writes. Works on latin1 text, so any byte survives; entries must be
 * latin1-encoded too (see the caller).
 */
export function appendToLog(plan: string, entries: string): string {
  const second = secondLogLine(plan)
  if (second !== null) throw new Error(`the plan has two ## Log sections (second at line ${second})`)
  let out = ''
  let inlog = false
  let held = ''
  for (const line of records(plan)) {
    if (line === '## Log') {
      inlog = true
      out += `${line}\n`
    } else if (inlog && line.startsWith('## ')) {
      out += `${entries}\n${line}\n`
      inlog = false
    } else if (inlog && BLANK.test(line)) {
      held += `${line}\n`
    } else if (inlog) {
      out += `${held}${line}\n`
      held = ''
    } else {
      out += `${line}\n`
    }
  }
  if (inlog) out += entries
  return out
}
