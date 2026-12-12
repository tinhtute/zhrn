// AGENTS.md path lists: the one parser that guard R6 and `zhrn check risk` share
// (plan check-stage-precision, R9). It imports nothing and does no work at load,
// because guard runs in the latency-gated `zhrn plan guard` path.

/** The "- <Key> paths:" lines an AGENTS.md can hold. */
export const PATH_LIST_KEYS = ['Always-review', 'High-risk', 'Review-exempt'] as const
export type PathListKey = (typeof PATH_LIST_KEYS)[number]
export type PathLists = Record<PathListKey, string[]>

/** One list value, read as the retired risk-facts script read it: split on commas, strip backticks and \r, trim, drop empties. */
export function tokenize(value: string): string[] {
  return value
    .split(',')
    .map((g) => g.replace(/[`\r]/g, '').trim())
    .filter((g) => g !== '')
}

/**
 * A bash `[[ path == glob ]]` pattern, ported from bash 5.3 lib/glob/sm_loop.c (GMATCH,
 * BRACKMATCH, PATSCAN, EXTMATCH) under the flags [[ ]] passes, FNM_EXTMATCH only, over code
 * points as in a UTF-8 locale. So "*" also crosses "/" (dir/** covers the subtree), extglob
 * ?(..) *(..) +(..) @(..) !(..) is on, a bracket takes [:class:], [.sym.], ranges by code point
 * (globasciiranges) and backslash escapes, an unclosed "[" is literal, and bash's own corner
 * cases (an unclosed group compares literally; "*" before an extglob needs one more character)
 * carry over.
 *
 * Where bash asks libc (wcscoll, wctype), the answer differs between macOS and glibc, so there is
 * no bash behaviour to match. A pattern holding such a construct throws GlobError (fail closed):
 * an [=c=] equivalence class, a [.sym.] range endpoint, a class name outside the 12 POSIX classes
 * plus "word" and "ascii". The check is textual and does not track brackets, so it also refuses
 * a few globs bash reads by code point (rel-[.]*\/v[0-9.]*); it never lets one through. Two libc
 * dependences are kept: a [:class:] tested against a character above ASCII reads Unicode
 * categories (bash's own answer varies by platform there), and the literal compare of an
 * unclosed extglob group uses code-point equality where bash calls wcscoll (equal for every
 * string pair a UTF-8 locale does not fold).
 * A match costing more than GLOB_STEP_BUDGET steps also throws. The budget caps steps, not
 * time: a long glob on a long path can still take seconds before it answers or throws.
 * Change the port only alongside the bash source.
 */
export function globMatches(glob: string, path: string): boolean {
  const reason = unsupported(glob)
  if (reason !== null) throw new GlobError(glob, reason)
  const m = new Matcher(glob, path)
  try {
    return m.gmatch(0, Array.from(path).length, 0, Array.from(glob).length, null) === 0
  } catch (e) {
    if (e instanceof RangeError) throw new GlobError(glob, 'too deep to match')
    throw e
  }
}

/** A glob zhrn refuses to match: a libc-dependent construct, or a match over the step budget. */
export class GlobError extends Error {
  constructor(glob: string, reason: string) {
    super(`glob ${JSON.stringify(glob)}: ${reason}`)
    this.name = 'GlobError'
  }
}

/** Matcher steps (gmatch, patscan and bracket calls) one globMatches call may take; real path globs stay far below it. */
export const GLOB_STEP_BUDGET = 1_000_000

const CLASS_NAMES = new Set(['alpha', 'upper', 'lower', 'digit', 'xdigit', 'space', 'print', 'punct', 'graph', 'cntrl', 'blank', 'alnum', 'word', 'ascii'])
const checked = new Map<string, string | null>()

/** Why a glob holds a libc-dependent construct, or null. Errs toward refusing (fail closed). */
function unsupported(glob: string): string | null {
  let reason = checked.get(glob)
  if (reason !== undefined) return reason
  reason = null
  if (/\[=[^]*?=\]/u.test(glob)) reason = 'looks like an [=c=] equivalence class, which depends on the libc collation'
  else if (/\[\.[^]*?\.\]-[^\]]|-\\?\[\.[^]*?\.\]/u.test(glob)) reason = 'looks like a [.sym.] range endpoint, which depends on the libc collation'
  else {
    for (const m of glob.matchAll(/\[:([^]*?):\]/gu)) {
      const name = (m[1] as string).replace(/\\(.)/gsu, '$1')
      if (!CLASS_NAMES.has(name)) {
        reason = `looks like a class [:${name}:] that is not one of the POSIX classes`
        break
      }
    }
  }
  checked.set(glob, reason)
  return reason
}

const NUL = '' // the C string terminator: reads past a sub-pattern's end see the rest of the pattern, then NUL
const NOMATCH = 1
/** smatch.c INVALID (WEOF): an unknown collating symbol, compared as an unsigned wchar, so above every character. */
const INVALID = 0xffffffff
type Ends = { pattern: number | null; string: number }

class Matcher {
  private readonly p: string[]
  private readonly s: string[]
  private steps = 0
  constructor(glob: string, path: string) {
    this.p = [...Array.from(glob), NUL]
    this.s = [...Array.from(path), NUL]
  }

  private at(i: number): string {
    return this.p[i] ?? NUL
  }

  private step(): void {
    if (++this.steps > GLOB_STEP_BUDGET) throw new GlobError(this.p.join(''), `over ${GLOB_STEP_BUDGET} steps to match`)
  }

  gmatch(string: number, se: number, pattern: number, pe: number, ends: Ends | null): number {
    this.step()
    let p = pattern
    let n = string
    while (p < pe) {
      let c = this.at(p++)
      let sc = n < se ? (this.s[n] as string) : NUL
      if (this.at(p) === '(' && c !== NUL && '+*?@!'.includes(c)) return this.extmatch(c, n, se, p, pe)
      switch (c) {
        case '?':
          if (sc === NUL) return NOMATCH
          break
        case '\\':
          if (p === pe && sc === '\\' && n + 1 === se) break
          if (p === pe) return NOMATCH
          c = this.at(p++)
          if (p > pe) return NOMATCH
          if (sc !== c) return NOMATCH
          break
        case '*': {
          if (ends !== null) {
            ends.pattern = p - 1
            ends.string = n
            return 0
          }
          if (p === pe) return 0
          for (c = this.at(p++); c === '?' || c === '*'; c = this.at(p++)) {
            if (c === '?' && this.at(p) === '(') {
              if (this.extmatch(c, n, se, p, pe) === 0) return 0
              p = this.patscan(p + 1, pe, NUL) ?? pe
            } else if (c === '?') {
              if (sc === NUL) return NOMATCH
              n++
              sc = n < se ? (this.s[n] as string) : NUL
            }
            if (c === '*' && this.at(p) === '(') {
              for (let newn = n; newn < se; ++newn) if (this.extmatch(c, newn, se, p, pe) === 0) return 0
              p = this.patscan(p + 1, pe, NUL) ?? pe
            }
            if (p === pe) break
          }
          if (c === NUL) return 0
          if (p === pe && (c === '?' || c === '*')) return 0
          if (n === se && (c === '!' || c === '?') && this.at(p) === '(') {
            --p
            if (this.extmatch(c, n, se, p, pe) === 0) return c === '!' ? NOMATCH : 0
            return c === '!' ? 0 : NOMATCH
          }
          const c1 = c === '\\' ? this.at(p) : c
          const end: Ends = { pattern: null, string: 0 }
          for (--p; n < se; ++n) {
            if (this.at(p + 1) !== '(' && !'?*+@!'.includes(this.at(p)) && c !== '[' && this.s[n] !== c1) continue
            if (this.gmatch(n, se, p, pe, end) === 0) {
              if (end.pattern === null) return 0
              break
            }
          }
          if (end.pattern !== null) {
            p = end.pattern
            n = end.string
            continue
          }
          return NOMATCH
        }
        case '[': {
          if (sc === NUL || n === se) return NOMATCH
          const next = this.brackmatch(p, sc)
          if (next === null) return NOMATCH
          p = next
          break
        }
        default:
          if (c !== sc) return NOMATCH
      }
      ++n
    }
    return n === se ? 0 : NOMATCH
  }

  /** PARSE_SUBBRACKET: `p` is at the type character; the index of the closing type character, or null. */
  private subbracket(p: number): number | null {
    const type = this.at(p)
    while (this.at(++p) !== NUL && !(type !== '.' && this.at(p) === ']')) {
      if (this.at(p) === type && this.at(p + 1) === ']') return p
    }
    return null
  }

  private collsym(from: number, len: number): number {
    const name = this.p.slice(from, from + len).join('')
    const code = COLLSYMS[name]
    if (code !== undefined) return code
    return len === 1 ? cp(name) : INVALID
  }

  /** BRACKMATCH: `p0` is just past the "["; the index after the bracket, or null for no match. */
  private brackmatch(p0: number, testc: string): number | null {
    this.step()
    const test = cp(testc)
    const savep = p0
    const unclosed = () => (testc === '[' ? savep : null)
    let p = p0
    const not = this.at(p) === '!' || this.at(p) === '^'
    if (not) ++p
    let c = this.at(p++)
    let matched = false
    for (;;) {
      let cstart = cp(c)
      let cend = cstart
      let forcecoll = false
      let close: number | null
      if (c === '[' && this.at(p) === '=' && (close = this.subbracket(p)) !== null) {
        p++
        const pc = this.collsym(p, close - p)
        p = close + 2
        if (test === pc) {
          p++
          matched = true
          break
        }
        c = this.at(p++)
        if (c === NUL) return unclosed()
        if (c === ']') break
        continue
      }
      if (c === '[' && this.at(p) === ':' && (close = this.subbracket(p)) !== null) {
        const name = this.p.slice(p + 1, close).join('').replace(/\\(.)/gsu, '$1')
        p = close + 2
        if (isClass(testc, name)) {
          p++
          matched = true
          break
        }
        c = this.at(p++)
        if (c === NUL) return unclosed()
        if (c === ']') break
        continue
      }
      if (c === '[' && this.at(p) === '.' && (close = this.subbracket(p)) !== null) {
        p++
        cstart = this.collsym(p, close - p)
        p = close + 2
        forcecoll = true
      }
      if (c === '\\') {
        if (this.at(p) === NUL) return unclosed()
        cstart = cp(this.at(p++))
      }
      cend = cstart
      let isrange = false
      if (c === NUL) return unclosed()
      c = this.at(p++)
      if (c === NUL) return unclosed()
      if (c === '-' && this.at(p) !== ']') {
        let ce = this.at(p++)
        if (ce === '\\') ce = this.at(p++)
        if (ce === NUL) return unclosed()
        cend = cp(ce)
        if (ce === '[' && this.at(p) === '.' && (close = this.subbracket(p)) !== null) {
          p++
          cend = this.collsym(p, close - p)
          p = close + 2
          forcecoll = true
        }
        c = this.at(p++)
        if (rangecmp(cstart, cend, forcecoll) > 0) {
          if (c === ']') break
          continue
        }
        isrange = true
      }
      if (!isrange && test === cstart) {
        matched = true
        break
      }
      if (isrange && rangecmp(test, cstart, forcecoll) >= 0 && rangecmp(test, cend, forcecoll) <= 0) {
        matched = true
        break
      }
      if (c === ']') break
    }
    if (!matched) return not ? p : null
    c = this.at(--p)
    for (;;) {
      if (c === NUL) return unclosed()
      c = this.at(p++)
      if (c === '[' && (this.at(p) === '=' || this.at(p) === ':' || this.at(p) === '.')) {
        const close = this.subbracket(p)
        if (close !== null) p = close + 2
      } else if (c === ']') break
      else if (c === '\\') {
        if (this.at(p) === NUL) return unclosed()
        ++p
      }
    }
    return not ? null : p
  }

  /** PATSCAN: the index just past the matching ")" (delim NUL) or "|", or null. */
  private patscan(string: number, end: number, delim: string): number | null {
    this.step()
    let pnest = 0
    let bnest = 0
    let skip = false
    let bfirst = -1
    if (string === end) return null
    for (let s = string; this.at(s) !== NUL; s++) {
      if (s >= end) return s
      if (skip) {
        skip = false
        continue
      }
      switch (this.at(s)) {
        case '\\':
          skip = true
          break
        case '[':
          if (bnest === 0) {
            bfirst = s + 1
            if (this.at(bfirst) === '!' || this.at(bfirst) === '^') bfirst++
            bnest++
          } else if (this.at(s + 1) === ':' || this.at(s + 1) === '.' || this.at(s + 1) === '=') {
            const t = this.subbracket(s + 1)
            if (t !== null) s = t + 2 - 1
          }
          break
        case ']':
          if (bnest && s !== bfirst) {
            bnest--
            bfirst = -1
          }
          break
        case '(':
          if (bnest === 0) pnest++
          break
        case ')':
          if (bnest === 0 && pnest-- <= 0) return s + 1
          break
        case '|':
          if (bnest === 0 && pnest === 0 && delim === '|') return s + 1
          break
      }
    }
    return null
  }

  private extmatch(xc: string, s: number, se: number, p: number, pe: number): number {
    const prest = this.patscan(p + (this.at(p) === '(' ? 1 : 0), pe, NUL)
    if (prest === null) {
      const a = this.p.slice(p - 1, pe).join('')
      const b = this.s.slice(s, se).join('')
      return pe - (p - 1) === se - s && a === b ? 0 : NOMATCH
    }
    let pnext: number | null
    switch (xc) {
      case '+':
      case '*':
        if (xc === '*' && this.gmatch(s, se, prest, pe, null) === 0) return 0
        for (let psub = p + 1; ; psub = pnext) {
          pnext = this.patscan(psub, pe, '|')
          if (pnext === null) return NOMATCH
          for (let srest = s; srest <= se; srest++) {
            const m1 = this.gmatch(s, srest, psub, pnext - 1, null) === 0
            if (
              m1 &&
              (this.gmatch(srest, se, prest, pe, null) === 0 || (s !== srest && this.gmatch(srest, se, p - 1, pe, null) === 0))
            )
              return 0
          }
          if (pnext === prest) break
        }
        return NOMATCH
      case '?':
      case '@':
        if (xc === '?' && this.gmatch(s, se, prest, pe, null) === 0) return 0
        for (let psub = p + 1; ; psub = pnext) {
          pnext = this.patscan(psub, pe, '|')
          if (pnext === null) return NOMATCH
          for (let srest = prest === pe ? se : s; srest <= se; srest++) {
            if (this.gmatch(s, srest, psub, pnext - 1, null) === 0 && this.gmatch(srest, se, prest, pe, null) === 0) return 0
          }
          if (pnext === prest) break
        }
        return NOMATCH
      default: // '!'
        for (let srest = s; srest <= se; srest++) {
          let m1 = false
          for (let psub = p + 1; ; psub = pnext) {
            pnext = this.patscan(psub, pe, '|')
            if (pnext === null) return NOMATCH
            if ((m1 = this.gmatch(s, srest, psub, pnext - 1, null) === 0)) break
            if (pnext === prest) break
          }
          if (!m1 && this.gmatch(srest, se, prest, pe, null) === 0) return 0
        }
        return NOMATCH
    }
  }
}

function cp(c: string): number {
  return c === NUL ? 0 : (c.codePointAt(0) as number)
}

/** charcmp_wc/rangecmp_wc with globasciiranges on: code point order (a collating symbol's wcscoll is taken as code point order). */
function rangecmp(c1: number, c2: number, _forcecoll: boolean): number {
  return c1 - c2
}

/** is_cclass/is_wcclass: ASCII by the C ctype tables, other code points by Unicode category; an unknown name matches nothing. */
function isClass(c: string, name: string): boolean {
  const code = cp(c)
  const ascii = code < 0x80
  const alpha = ascii ? /^[A-Za-z]$/.test(c) : /^\p{L}$/u.test(c)
  const digit = /^[0-9]$/.test(c)
  const space = ascii ? /^[ \t\n\v\f\r]$/.test(c) : /^\s$/u.test(c)
  const cntrl = ascii ? code < 0x20 || code === 0x7f : /^\p{Cc}$/u.test(c)
  const graph = ascii ? code > 0x20 && code < 0x7f : !space && !cntrl && !/^\p{Z}$/u.test(c)
  switch (name) {
    case 'alpha': return alpha
    case 'upper': return ascii ? /^[A-Z]$/.test(c) : /^\p{Lu}$/u.test(c)
    case 'lower': return ascii ? /^[a-z]$/.test(c) : /^\p{Ll}$/u.test(c)
    case 'digit': return digit
    case 'xdigit': return /^[0-9A-Fa-f]$/.test(c)
    case 'space': return space
    case 'print': return graph || c === ' '
    case 'punct': return graph && !alpha && !digit && (ascii || /^[\p{P}\p{S}]$/u.test(c))
    case 'graph': return graph
    case 'cntrl': return cntrl
    case 'blank': return c === ' ' || c === '\t'
    case 'alnum': return alpha || digit
    case 'word': return alpha || digit || c === '_'
    case 'ascii': return ascii
    default: return false
  }
}

/** lib/glob/collsyms.h: the POSIX collating symbol names. */
const COLLSYMS: Record<string, number> = Object.assign(Object.create(null) as Record<string, number>, {
  NUL: 0, SOH: 1, STX: 2, ETX: 3, EOT: 4, ENQ: 5, ACK: 6, alert: 7, BS: 8, backspace: 8, HT: 9, tab: 9,
  LF: 10, newline: 10, VT: 11, 'vertical-tab': 11, FF: 12, 'form-feed': 12, CR: 13, 'carriage-return': 13,
  SO: 14, SI: 15, DLE: 16, DC1: 17, DC2: 18, DC3: 19, DC4: 20, NAK: 21, SYN: 22, ETB: 23, CAN: 24, EM: 25,
  SUB: 26, ESC: 27, IS4: 28, FS: 28, IS3: 29, GS: 29, IS2: 30, RS: 30, IS1: 31, US: 31, space: 32,
  'exclamation-mark': 33, 'quotation-mark': 34, 'number-sign': 35, 'dollar-sign': 36, 'percent-sign': 37,
  ampersand: 38, apostrophe: 39, 'left-parenthesis': 40, 'right-parenthesis': 41, asterisk: 42,
  'plus-sign': 43, comma: 44, hyphen: 45, 'hyphen-minus': 45, minus: 45, dash: 45, period: 46,
  'full-stop': 46, slash: 47, solidus: 47, zero: 48, one: 49, two: 50, three: 51, four: 52, five: 53,
  six: 54, seven: 55, eight: 56, nine: 57, colon: 58, semicolon: 59, 'less-than-sign': 60,
  'equals-sign': 61, 'greater-than-sign': 62, 'question-mark': 63, 'commercial-at': 64,
  'left-square-bracket': 91, backslash: 92, 'reverse-solidus': 92, 'right-square-bracket': 93,
  circumflex: 94, 'circumflex-accent': 94, underscore: 95, 'grave-accent': 96, 'left-brace': 123,
  'left-curly-bracket': 123, 'vertical-line': 124, 'right-brace': 125, 'right-curly-bracket': 125,
  tilde: 126, DEL: 127,
})

const LINE = /^- (Always-review|High-risk|Review-exempt) paths:\s*([^\n]*)$/

/** The globs of every "- <Key> paths:" line, per key, in file order. Only column-0 lines with the exact key count; a CRLF line or a mid-line \r is read. */
export function pathLists(agentsText: string): PathLists {
  const lists: PathLists = { 'Always-review': [], 'High-risk': [], 'Review-exempt': [] }
  for (const line of agentsText.split('\n')) {
    const match = LINE.exec(line.replace(/\r$/, ''))
    if (match?.[1] !== undefined && match[2] !== undefined) lists[match[1] as PathListKey].push(...tokenize(match[2]))
  }
  return lists
}
