// AGENTS.md path lists: the one parser that guard R6 and `zhrn check risk` share
// (plan check-stage-precision, R9). It imports nothing and does no work at load,
// because guard runs in the latency-gated `zhrn plan guard` path.

/** The "- <Key> paths:" lines an AGENTS.md can hold. */
export const PATH_LIST_KEYS = ['Always-review', 'High-risk', 'Review-exempt'] as const
export type PathListKey = (typeof PATH_LIST_KEYS)[number]
export type PathLists = Record<PathListKey, string[]>

/** One list value, read as risk-facts.sh reads it: split on commas, strip backticks and \r, trim, drop empties. */
export function tokenize(value: string): string[] {
  return value
    .split(',')
    .map((g) => g.replace(/[`\r]/g, '').trim())
    .filter((g) => g !== '')
}

/**
 * A bash `[[ path == glob ]]` pattern: "*" also crosses "/", so dir/** covers the subtree;
 * "?" is one character; "[..]" is a class ("!" or "^" negates, "]" first is literal);
 * an unclosed "[" is literal; a backslash makes the next character literal.
 */
export function globMatches(glob: string, path: string): boolean {
  let source = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] as string
    if (c === '*') {
      while (glob[i + 1] === '*') i++
      source += '[\\s\\S]*'
    } else if (c === '?') source += '[\\s\\S]'
    else if (c === '\\' && i + 1 < glob.length) source += escape(glob[++i] as string)
    else if (c === '[') {
      const end = classEnd(glob, i)
      if (end < 0) source += '\\['
      else {
        let body = glob.slice(i + 1, end)
        const negate = body.startsWith('!') || body.startsWith('^')
        if (negate) body = body.slice(1)
        source += '[' + (negate ? '^' : '') + body.replace(/[\\\]^]/g, '\\$&') + ']'
        i = end
      }
    } else source += escape(c)
  }
  return new RegExp('^' + source + '$').test(path)
}

function escape(c: string): string {
  return c.replace(/[.*+?^$(){}|[\]\\/-]/g, '\\$&')
}

/** The index of the "]" closing the class opened at `open`, or -1 when it never closes. */
function classEnd(glob: string, open: number): number {
  let j = open + 1
  if (glob[j] === '!' || glob[j] === '^') j++
  if (glob[j] === ']') j++
  return glob.indexOf(']', j)
}

const LINE = /^- (Always-review|High-risk|Review-exempt) paths:\s*(.*)$/

/** The globs of every "- <Key> paths:" line, per key, in file order. Only column-0 lines with the exact key count; a CRLF line is read. */
export function pathLists(agentsText: string): PathLists {
  const lists: PathLists = { 'Always-review': [], 'High-risk': [], 'Review-exempt': [] }
  for (const line of agentsText.split('\n')) {
    const match = LINE.exec(line.replace(/\r$/, ''))
    if (match?.[1] !== undefined && match[2] !== undefined) lists[match[1] as PathListKey].push(...tokenize(match[2]))
  }
  return lists
}
