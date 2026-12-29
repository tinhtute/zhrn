// .monows/proof-policy.json, version 2: the code domains whose changes need formal checks. This module parses
// the file, matches domains to changed paths, says which classes a proof set lacks and what a new policy takes away, and
// reads `zstack-cli check formal` options from a command's text. Pure: guard.ts does the git reads and the refusals.
//
// Shape, and nothing else (an unknown key, a missing key or a bad value does not parse, fail closed):
//   {"version": 2, "domains": [{
//     "name": "installer",               a-z, 0-9 and "-"; each name once
//     "globs": ["cli/src/installer/**"], cli/src/paths globs against repository-relative changed paths
//     "class": "property",               one of PROOF_CLASSES
//     "checks": ["zstack-cli check formal --expect pass -- <cmd>",
//                "zstack-cli check formal --expect violation --violation-exit <n> -- <cmd>"]}]}
// checks are proof commands as a plan's p line holds them; together they hold both wrappers. An empty domains
// list requires nothing. The class a gate needs is read at the range base (--range: the base; --staged: the fork
// point from the default branch, as models.json), never at the head. The checks a range reruns: coveredDomains.

import { GlobError, globMatches } from '../paths'
import { PROOF_CLASSES, type ProofClass } from './types'

/** The proof policy file, read at the range base. */
export const POLICY_FILE = '.monows/proof-policy.json'

const CHECKS_SHAPE = '"checks":["zstack-cli check formal --expect pass -- <cmd>","zstack-cli check formal --expect violation --violation-exit <n> -- <cmd>"]'
export const POLICY_SHAPE = '{"version":2,"domains":[{"name":"<name>","globs":["<glob>"],"class":"<class>",' + CHECKS_SHAPE + '}]}'

/** The one edit that turns a version 1 file into version 2; there is no reader for version 1. */
export const VERSION_1 =
  'version 1 is no longer read; set "version" to 2, rename "rules" to "domains", and replace each {"glob":"<glob>","class":"<class>"} with {"name":"<name>","globs":["<glob>"],"class":"<class>",' + CHECKS_SHAPE + '}'

export interface PolicyDomain {
  name: string
  globs: string[]
  class: ProofClass
  checks: string[]
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Why the object's keys are not exactly `keys`, or null. */
function keyProblem(value: Record<string, unknown>, keys: string[]): string | null {
  const extra = Object.keys(value).find((k) => !keys.includes(k))
  if (extra !== undefined) return 'unknown key ' + extra
  const absent = keys.find((k) => !(k in value))
  return absent === undefined ? null : 'no ' + absent
}

/** The domains of a policy text, or why it does not parse. `dropGlobs` leaves out a glob the matcher refuses and keeps its domain: for comparing, never for matching. */
export function parseProofPolicy(text: string, dropGlobs = false): PolicyDomain[] | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return 'invalid JSON (' + (e instanceof Error ? e.message : String(e)) + ')'
  }
  if (!isObject(parsed)) return 'not a JSON object'
  if (parsed['version'] === 1) return VERSION_1
  if (parsed['version'] !== 2) return 'version is not 2'
  const keys = keyProblem(parsed, ['version', 'domains'])
  if (keys !== null) return keys
  if (!Array.isArray(parsed['domains'])) return 'domains is not a list'
  const domains: PolicyDomain[] = []
  for (const [i, raw] of (parsed['domains'] as unknown[]).entries()) {
    const domain = parseDomain(raw, dropGlobs)
    if (typeof domain === 'string') return 'domains[' + i + ']: ' + domain
    if (domains.some((d) => d.name === domain.name)) return 'domains[' + i + ']: name ' + domain.name + ' is used twice'
    domains.push(domain)
  }
  return domains
}

function parseDomain(raw: unknown, dropGlobs: boolean): PolicyDomain | string {
  if (!isObject(raw)) return 'not an object'
  const keys = keyProblem(raw, ['name', 'globs', 'class', 'checks'])
  if (keys !== null) return keys
  const { name, globs, class: cls, checks } = raw
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(name)) return 'name must match [a-z0-9][a-z0-9-]*'
  if (!isTextList(globs)) return 'globs is not a list of one or more non-empty strings'
  const read: string[] = []
  for (const glob of globs) {
    try {
      globMatches(glob, POLICY_FILE)
      read.push(glob)
    } catch (e) {
      if (!dropGlobs) return 'glob ' + glob + ': ' + (e instanceof Error ? e.message : String(e))
    }
  }
  const known = PROOF_CLASSES.find((c) => c === cls)
  if (known === undefined) return 'class ' + String(cls) + ' is not one of ' + PROOF_CLASSES.join(',')
  if (!isTextList(checks)) return 'checks is not a list of one or more non-empty strings'
  // A command the plan block cannot hold (block.ts, <cmd>) could never be in a proof set.
  const unfit = checks.find((c) => c !== c.trim() || !/^[\x20-\x7e]*$/.test(c))
  if (unfit !== undefined) return 'check ' + JSON.stringify(unfit) + ' is not printable ASCII without a tab, a line break or outer spaces'
  const held = new Set(checks.flatMap((c) => [...wrapperExpects(c)]))
  if (!held.has('pass')) return 'checks lacks a zstack-cli check formal --expect pass command'
  if (!held.has('violation')) return 'checks lacks a zstack-cli check formal --expect violation command (with --violation-exit or --violation-match)'
  return { name, globs: read, class: known, checks }
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && v !== '')
}

/** Whether a changed path is covered. A submodule or a link at the root of `<dir>/**` changes as `<dir>`. */
export const covers = (globs: string[], path: string): boolean => globs.some((g) => globMatches(g, path) || (g.endsWith('/**') && globMatches(g, path + '/')))

/** The domains the changed paths match; null paths (no range) match every domain (fail closed). */
export function matchedDomains(domains: PolicyDomain[], paths: string[] | null): PolicyDomain[] | string {
  try {
    return domains.filter((d) => paths === null || paths.some((p) => covers(d.globs, p)))
  } catch (e) {
    if (e instanceof GlobError) return POLICY_FILE + ': ' + e.message
    throw e
  }
}

/** The classes of these domains that a proof set does not list. */
export function lackedClasses(domains: PolicyDomain[], classes: string[]): ProofClass[] {
  return PROOF_CLASSES.filter((c) => !classes.includes(c) && domains.some((d) => d.class === c))
}

/**
 * The domains of `after` whose checks a diff has to pass again: a glob of the domain matches a changed path, in
 * `before` or in `after`, or the diff changes the domain's own entry. A domain that is gone from `after` has no
 * command left to run; taking it out needs the owner's line (policyLosses).
 */
export function coveredDomains(before: PolicyDomain[], after: PolicyDomain[], paths: string[]): PolicyDomain[] {
  return after.filter((now) => {
    const old = before.find((d) => d.name === now.name)
    return JSON.stringify(old) !== JSON.stringify(now) || paths.some((p) => covers([...now.globs, ...(old?.globs ?? [])], p))
  })
}

/** A check's text without the digest its own options hold: a renewed one takes nothing away. After ` -- ` it belongs to the checker. */
const undated = (check: string): string => {
  const end = (check + ' -- ').indexOf(' -- ')
  return check.slice(0, end).replace(/ --synced [0-9a-f]{64}(?= |$)/, ' --synced') + check.slice(end)
}

/**
 * What `after` takes away from the domains of `before`, matched by name: the domain, a glob, its class (when it
 * moves earlier in PROOF_CLASSES) or a check, by its place in the base's list from 1. `was` is that check's text; a new digest is no loss (undated).
 */
export function policyLosses(before: PolicyDomain[], after: PolicyDomain[]): { part: string; was?: string }[] {
  return before.flatMap((old) => {
    const now = after.find((d) => d.name === old.name)
    if (now === undefined) return [{ part: old.name }]
    return [
      ...old.globs.filter((g) => !now.globs.includes(g)).map((g) => ({ part: old.name + ' glob ' + g })),
      ...(PROOF_CLASSES.indexOf(now.class) < PROOF_CLASSES.indexOf(old.class) ? [{ part: old.name + ' class ' + old.class }] : []),
      ...old.checks.flatMap((c, i) => (now.checks.some((n) => undated(n) === undated(c)) ? [] : [{ part: old.name + ' check ' + (i + 1), was: c }])),
    ]
  })
}

/** One single-quoted shell word. */
export function shellWord(text: string): string {
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

// ── Reading a wrapper from a command's text ─────────────────────────────────

export const DEFAULT_FORMAL_TIMEOUT = 280
export type FormalOptions = {
  expect: 'pass' | 'violation' | undefined
  timeout: number
  violationExit: number | undefined
  violationMatch: RegExp | undefined
  /** The files a hand-written model restates, and the digest of their contents when it was last compared with them. */
  sources: string[]
  synced: string | undefined
  command: string[]
}
export type FormalArgs = { help: true } | ({ help: false } & FormalOptions) | null

/**
 * The options of `zstack-cli check formal <argv>`; null is a usage error. One parser for both readers:
 * the formal wrapper runs with it, and wrapperExpects reads a proof's wrapper options with it, so the two cannot drift.
 */
export function parseFormalArgs(argv: string[]): FormalArgs {
  const parsed = parseFormalOptions(argv)
  // --expect violation with no declared signal could never be satisfied honestly: fail closed.
  if (parsed !== null && !parsed.help && parsed.expect === 'violation' && parsed.violationExit === undefined && parsed.violationMatch === undefined) {
    return null
  }
  // One without the other would look like a sync check and compare nothing.
  if (parsed !== null && !parsed.help && (parsed.sources.length > 0) !== (parsed.synced !== undefined)) return null
  return parsed
}

function parseFormalOptions(argv: string[]): FormalArgs {
  const opts: FormalOptions = {
    expect: undefined,
    timeout: DEFAULT_FORMAL_TIMEOUT,
    violationExit: undefined,
    violationMatch: undefined,
    sources: [],
    synced: undefined,
    command: [],
  }
  let i = 0
  const value = (): string | undefined => argv[++i]
  for (; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--') {
      opts.command = argv.slice(i + 1)
      return opts.command.length === 0 ? null : { help: false, ...opts }
    }
    if (arg === '-h' || arg === '--help') return { help: true }
    if (arg === '--expect') {
      const v = value()
      // a second --expect would let the text `--expect violation` stand in a command that expects pass
      if (opts.expect !== undefined || (v !== 'pass' && v !== 'violation')) return null
      opts.expect = v
    } else if (arg === '-t' || (arg.startsWith('-t') && arg.length > 2)) {
      const v = arg === '-t' ? value() : arg.slice(2)
      if (v === undefined || !/^\d+(\.\d+)?$/.test(v)) return null
      opts.timeout = Number(v)
    } else if (arg === '--violation-exit') {
      const v = value()
      // 126 and 127 classify as tool missing first, so they could never mean violation.
      if (v === undefined || !/^\d+$/.test(v)) return null
      const n = Number(v)
      if (n < 1 || n > 255 || n === 126 || n === 127) return null
      opts.violationExit = n
    } else if (arg === '--violation-match') {
      const v = value()
      if (v === undefined || v === '') return null
      try {
        opts.violationMatch = new RegExp(v, 'm')
      } catch {
        return null
      }
    } else if (arg === '--source') {
      const v = value()
      if (v === undefined || v === '' || opts.sources.includes(v)) return null
      opts.sources.push(v)
    } else if (arg === '--synced') {
      const v = value()
      if (opts.synced !== undefined || v === undefined || !/^[0-9a-f]{64}$/.test(v)) return null
      opts.synced = v
    } else {
      return null
    }
  }
  return null // no `--`: the command boundary is required
}

/**
 * The shell words of a command, split into simple commands at &&, ||, ;, |, & and line breaks outside
 * quotes; single and double quotes and backslash escapes as sh reads them. Null when a quote is open
 * or the command uses a construct read here as nothing (backticks, $( ), a subshell): never a wrapper.
 * `ops` receives each operator that ends a non-empty simple command, so a caller can tell a chain whose
 * exit status is the last command's (&& only) from one that throws a status away (||, ;, |, &).
 */
export function simpleCommands(command: string, ops: string[] = []): string[][] | null {
  const commands: string[][] = []
  let words: string[] = []
  let word: string | null = null
  const end = (): void => {
    if (word !== null) words.push(word)
    word = null
  }
  const split = (op: string | null): void => {
    end()
    if (words.length > 0) {
      commands.push(words)
      if (op !== null) ops.push(op)
    } else if (op !== null && op !== '\n') ops.push(op)
    words = []
  }
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i] as string
    if (c === "'") {
      const close = command.indexOf("'", i + 1)
      if (close === -1) return null
      word = (word ?? '') + command.slice(i + 1, close)
      i = close
    } else if (c === '"') {
      let j = i + 1
      let text = ''
      for (; j < command.length && command[j] !== '"'; j += 1) {
        const d = command[j] as string
        if (d === '`' || (d === '$' && command[j + 1] === '(')) return null
        if (d === '\\' && j + 1 < command.length && '$`"\\\n'.includes(command[j + 1] as string)) {
          text += command[j + 1]
          j += 1
        } else text += d
      }
      if (j >= command.length) return null
      word = (word ?? '') + text
      i = j
    } else if (c === '\\') {
      if (i + 1 >= command.length) return null
      word = (word ?? '') + command[i + 1]
      i += 1
    } else if (c === '`' || c === '(' || c === ')' || (c === '$' && command[i + 1] === '(')) {
      return null
    } else if (c === ';' || c === '&' || c === '|' || c === '\n') {
      const doubled = (c === '&' || c === '|') && command[i + 1] === c
      split(doubled ? c + c : c)
      if (doubled) i += 1
    } else if (c === ' ' || c === '\t') {
      end()
    } else {
      word = (word ?? '') + c
    }
  }
  split(null)
  return commands
}

/** How a simple command names zstack-cli: a word whose basename is zstack-cli or zstack-cli-dev, or bun [run] [--bun] <.../cli.ts or zstack-cli*.js>. */
function zhrnAt(words: string[]): number {
  let i = 0
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i] as string)) i += 1
  const base = (w: string | undefined): string => (w ?? '').slice((w ?? '').lastIndexOf('/') + 1)
  if (/^zstack-cli(-dev)?$/.test(base(words[i]))) return i + 1
  if (base(words[i]) !== 'bun') return -1
  i += 1
  while (words[i] === 'run' || words[i] === '--bun') i += 1
  return /^(cli\.ts|zstack-cli[A-Za-z0-9._-]*\.js)$/.test(base(words[i])) ? i + 1 : -1
}

/**
 * POLICY: the --expect outcomes a proof command asks zstack-cli check formal for, read from its text alone
 * (never run). A simple command counts only when its command word is zstack-cli (see zhrnAt) followed by
 * check formal, and its options parse with parseFormalArgs, the parser zstack-cli check formal itself uses
 * (cli/src/check/formal.ts): one --expect, -t <seconds>, --violation-exit <1-255, not 126 or 127>,
 * --violation-match <regex>, --source <path> with --synced <sha256>, nothing else, and a command after --. --expect violation counts only with
 * --violation-exit or --violation-match; -h never counts.
 * Whether the wrapped command is a real checker is not judged here (NG7).
 */
export function wrapperExpects(command: string): Set<'pass' | 'violation'> {
  const found = new Set<'pass' | 'violation'>()
  const ops: string[] = []
  const commands = simpleCommands(command, ops)
  // Only an && chain fails when the wrapper fails; ||, ;, |, & or a line break let its verdict go unseen.
  if (commands === null || ops.some((op) => op !== '&&')) return found
  for (const words of commands) {
    const at = zhrnAt(words)
    if (at === -1 || words[at] !== 'check' || words[at + 1] !== 'formal') continue
    const parsed = parseFormalArgs(words.slice(at + 2))
    if (parsed === null || parsed.help || parsed.expect === undefined) continue
    found.add(parsed.expect)
  }
  return found
}
