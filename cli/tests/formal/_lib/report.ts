// Checks the TLA-ts triage report (plan formal-gate, R11), or one module's fragment of it.
// Usage: bun --bun report.ts <readme> (--src-list <file> | --fragment)
//   --src-list  one repo-relative path per line (git ls-files cli/src): the Triage
//               table must hold exactly one row per path and no other row
//   --fragment  skip that completeness check (a wave-2 module fragment)
// Exit 0 the report holds; 1 it does not (one `FAIL report:` line per problem); 2 usage.
// The format is in CONVENTIONS.md, "Triage fragments".

import { existsSync, readFileSync } from 'node:fs'

export const TOOLS = ['fast-check', 'quint', 'tla-ts'] as const
const TRIAGE_HEADER = ['file', ...TOOLS]
const RESULT_HEADER = ['file', 'tool', 'coverage', 'runtime', 'ci', 'bugs']
const CI = ['yes', 'local-only']

/** The table rows (cells trimmed) under `## <name>`, header first; null when the section is missing. */
function table(text: string, name: string): string[][] | null {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.trim() === `## ${name}`)
  if (start === -1) return null
  const rows: string[][] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break
    const t = line.trim()
    if (!t.startsWith('|')) continue
    if (/^\|[\s:|-]+\|$/.test(t)) continue
    rows.push(t.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
  }
  return rows
}

function path(cell: string): string | null {
  const m = /^`([^`]+)`$/.exec(cell)
  return m === null ? null : (m[1] as string)
}

/** Every problem with the report; empty when it holds. srcFiles null = fragment. */
export function checkReport(text: string, srcFiles: readonly string[] | null): string[] {
  const errors: string[] = []
  const triage = table(text, 'Triage')
  const results = table(text, 'Results')
  if (triage === null) errors.push('no "## Triage" section')
  if (results === null) errors.push('no "## Results" section')
  if (triage === null || results === null) return errors

  // file -> tool -> fits?
  const fits = new Map<string, Map<string, boolean>>()
  const [th, ...trows] = triage
  if (th?.join('|') !== TRIAGE_HEADER.join('|')) errors.push(`Triage header must be | ${TRIAGE_HEADER.join(' | ')} |`)
  for (const row of trows) {
    const file = path(row[0] ?? '')
    if (file === null || row.length !== TRIAGE_HEADER.length) {
      errors.push(`Triage row malformed: | ${row.join(' | ')} |`)
      continue
    }
    if (fits.has(file)) errors.push(`Triage has more than one row for ${file}`)
    const cells = new Map<string, boolean>()
    TOOLS.forEach((tool, i) => {
      const cell = row[i + 1] as string
      const m = /^(fits|none): \S/.exec(cell)
      if (m === null) errors.push(`Triage ${file} ${tool}: cell must be "fits: <why>" or "none: <why>", got "${cell}"`)
      cells.set(tool, m?.[1] === 'fits')
    })
    fits.set(file, cells)
  }
  if (srcFiles !== null) {
    const src = new Set(srcFiles)
    for (const f of srcFiles) if (!fits.has(f)) errors.push(`Triage has no row for ${f}`)
    for (const f of fits.keys()) if (!src.has(f)) errors.push(`Triage row for ${f}, which is not under cli/src`)
  }

  const seen = new Map<string, number>()
  const [rh, ...rrows] = results
  if (rh?.join('|') !== RESULT_HEADER.join('|')) errors.push(`Results header must be | ${RESULT_HEADER.join(' | ')} |`)
  for (const row of rrows) {
    const file = path(row[0] ?? '')
    const [, tool = '', , , ci = ''] = row
    if (file === null || row.length !== RESULT_HEADER.length || row.some((c) => c === '')) {
      errors.push(`Results row malformed: | ${row.join(' | ')} |`)
      continue
    }
    if (!(TOOLS as readonly string[]).includes(tool)) errors.push(`Results ${file}: tool must be one of ${TOOLS.join(', ')}, got "${tool}"`)
    if (!CI.includes(ci)) errors.push(`Results ${file} ${tool}: ci must be yes or local-only, got "${ci}"`)
    const cell = fits.get(file)?.get(tool)
    if (cell === undefined) errors.push(`Results row for ${file} ${tool} has no Triage cell`)
    else if (!cell) errors.push(`Results row for ${file} ${tool}, whose Triage cell is none`)
    seen.set(`${file}\t${tool}`, (seen.get(`${file}\t${tool}`) ?? 0) + 1)
  }
  for (const [file, cells] of fits) {
    for (const [tool, isFit] of cells) {
      const n = seen.get(`${file}\t${tool}`) ?? 0
      if (isFit && n === 0) errors.push(`${file} ${tool} fits but has no Results row`)
      if (n > 1) errors.push(`${file} ${tool} has ${n} Results rows`)
    }
  }
  return errors
}

if (import.meta.main) {
  const [readme, mode, list] = process.argv.slice(2)
  if (readme === undefined || !(mode === '--fragment' || (mode === '--src-list' && list !== undefined))) {
    console.error('usage: bun --bun report.ts <readme> (--src-list <file> | --fragment)')
    process.exit(2)
  }
  if (!existsSync(readme)) {
    console.log(`FAIL report: ${readme} does not exist (the lead writes it in formal-gate T6)`)
    process.exit(1)
  }
  const src = mode === '--fragment' ? null : readFileSync(list as string, 'utf8').split('\n').filter((l) => l !== '')
  const errors = checkReport(readFileSync(readme, 'utf8'), src)
  for (const e of errors) console.log(`FAIL report: ${e}`)
  if (errors.length > 0) process.exit(1)
  console.log(`PASS report: ${readme}${src === null ? ' (fragment)' : `, ${src.length} src files`}`)
}
