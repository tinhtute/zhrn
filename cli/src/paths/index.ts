// AGENTS.md path lists: the one parser that guard R6 and `zhrn check risk` share
// (plan check-stage-precision, R9). It imports nothing and does no work at load,
// because guard runs in the latency-gated `zhrn plan guard` path.

/** The "- <Key> paths:" lines an AGENTS.md can hold. */
export const PATH_LIST_KEYS = ['Always-review', 'High-risk', 'Review-exempt'] as const
export type PathListKey = (typeof PATH_LIST_KEYS)[number]
export type PathLists = Record<PathListKey, string[]>

/** One list value: split on commas and whitespace, strip backticks and \r, drop empties. */
export function tokenize(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((g) => g.replace(/[`\r]/g, ''))
    .filter((g) => g !== '')
}

/** A shell case pattern: "*" also crosses "/", so dir/** covers the subtree; "[" is literal. */
export function globMatches(glob: string, path: string): boolean {
  const source = glob.replace(/[.+^$(){}|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.')
  return new RegExp('^' + source + '$').test(path)
}

const LINE = /^- (Always-review|High-risk|Review-exempt) paths:\s*(.*)$/

/** The globs of every "- <Key> paths:" line, per key, in file order. Only column-0 lines with the exact key count. */
export function pathLists(agentsText: string): PathLists {
  const lists: PathLists = { 'Always-review': [], 'High-risk': [], 'Review-exempt': [] }
  for (const line of agentsText.split('\n')) {
    const match = LINE.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined) lists[match[1] as PathListKey].push(...tokenize(match[2]))
  }
  return lists
}
