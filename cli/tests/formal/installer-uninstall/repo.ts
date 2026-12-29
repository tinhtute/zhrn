// Throwaway repositories for the installer checks (installer-install, installer-uninstall):
// a hermetic environment, a generator of pre-existing consumer files, and a byte map of
// a work tree. Not a check (no .fc.ts suffix); the installer-* props files import it.

import { spawnSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { boolean, constantFrom, oneof, constant, record, type Arbitrary } from 'fast-check'

// Hermetic before any installer call: no real registry, no global or system git config
// (a global core.hooksPath would make install refuse here and not in CI).
process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-xdg-'))
process.env.GIT_CONFIG_GLOBAL = '/dev/null'
process.env.GIT_CONFIG_NOSYSTEM = '1'

export type Files = Record<string, string>
export interface Scenario {
  readonly git: boolean
  readonly files: Files
}

export const WORKFLOW = '.monows/WORKFLOW.md'
export const PROJECT = '.monows/PROJECT.md'
export const AGENTS = 'AGENTS.md'
export const GITIGNORE = '.gitignore'
export const GITATTRIBUTES = '.gitattributes'
export const CI = '.github/workflows/zhrn-plan-guard.yml'

const absent = constant(undefined)
const maybe = (...pool: string[]): Arbitrary<string | undefined> => oneof(absent, constantFrom(...pool))

/**
 * Pre-existing consumer files. Every .gitignore here ends in one newline with no blank-line
 * runs, and no AGENTS.md is empty or whitespace only; the untidy and blank cases are the
 * gitignoreBytes and emptyAgents properties of installer-uninstall/roundtrip.props.ts.
 */
export const scenario: Arbitrary<Scenario> = record({
  git: boolean(),
  wf: maybe('mine\n', '# my workflow\n\nsteps\n'),
  pj: maybe('# my project\n', 'notes\n'),
  ag: maybe('# Team\n\nrules\n', 'x', '# Agents\n'),
  gi: maybe('node_modules\n', 'dist\n/.zhrn/\n', '# zhrn managed set\nbuild\n'),
  ga: maybe('*.png binary\n', '*.png binary', '\n\n*.png binary\n\n\n', '.monows/plans/**/*.md merge=zhrn-plan\n'),
  ci: maybe('name: mine\n'),
}).map(({ git, wf, pj, ag, gi, ga, ci }) => {
  const files: Files = {}
  const put = (path: string, content: string | undefined): void => {
    if (content !== undefined) files[path] = content
  }
  put(WORKFLOW, wf)
  put(PROJECT, pj)
  put(AGENTS, ag)
  put(GITIGNORE, gi)
  put(GITATTRIBUTES, ga)
  put(CI, ci)
  return { git, files }
})

export function makeRepo(s: Scenario): string {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-repo-'))
  if (s.git) {
    const r = spawnSync('git', ['init', '-q', root], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`git init failed: ${r.stderr}`)
  }
  for (const [path, content] of Object.entries(s.files)) writeAt(root, path, content)
  return root
}

export function writeAt(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

/** path → bytes (latin1) of every file under root, .git excluded; empty directories do not count. */
export function tree(root: string, rel = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const name of readdirSync(join(root, rel)).sort()) {
    if (rel === '' && name === '.git') continue
    const path = rel === '' ? name : `${rel}/${name}`
    if (lstatSync(join(root, path)).isDirectory()) for (const [k, v] of tree(root, path)) out.set(k, v)
    else out.set(path, readFileSync(join(root, path), 'latin1'))
  }
  return out
}

export function sameTree(a: Map<string, string>, b: Map<string, string>): boolean {
  return a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)
}

/** The hook files of a git repository (install writes them outside the work tree). */
export function hooks(root: string): string[] {
  try {
    return readdirSync(join(root, '.git', 'hooks')).filter((n) => !n.endsWith('.sample')).sort()
  } catch {
    return []
  }
}
