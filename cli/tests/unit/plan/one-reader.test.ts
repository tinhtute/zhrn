import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Plan state has one reader: block.ts parses blocks, model.ts the Goal, Log and Validation sections, and
// baseline.ts (import-free, loaded by the guard) the Log's baselines. Every other module of src/plan asks model.ts.
const PLAN = join(import.meta.dir, '../../../src/plan')
const READERS = ['baseline.ts', 'block.ts', 'model.ts']

/** The code lines of source that parse a block or look for a section heading; comments and messages do not count. */
function reads(source: string): string[] {
  return source
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\/?\*)/.test(line))
    .filter((line) => /\bparseBlock\b|(['"`/^(|]|\\n)##( |\\s)/.test(line))
}

test('only block.ts, model.ts and baseline.ts read blocks or the Goal, Log and Validation sections', () => {
  const others = readdirSync(PLAN).filter((name) => name.endsWith('.ts') && !READERS.includes(name)).sort()
  expect(others).toContain('guard.ts')
  expect(others).toContain('trailer.ts')
  const found = others.flatMap((name) => reads(readFileSync(join(PLAN, name), 'utf8')).map((line) => `${name}: ${line}`))
  // migrate.ts alone spells a heading: it hands model.ts the old plans' `##  Log ` as `## Log`.
  expect(found).toEqual([expect.stringMatching(/^migrate\.ts: .*\.replace\(\/\^## \\s\*\(Log\|Validation\)\\s\*\$\/, '## \$1'\)/)])
})

test('the scan sees every way a module has read a plan, and no message or comment', () => {
  const readers = [
    "import { endLine, parseBlock } from './block'",
    '  const parsed = parseBlock(text)',
    "  const start = lines.indexOf('## Log')",
    "  for (const entry of entries(text, '## Validation')) {",
    "    if (line.startsWith('## ')) break",
    '  const goal = /^## Goal$/m.exec(text)',
    '    if (/^## (Log|Validation)$/.test(line)) inside = true',
    '  const start = lines.indexOf(`## ${name}`)',
    "  const log = text.split('\\n## Log\\n')[1]",
  ]
  for (const line of readers) expect(reads(line)).toEqual([line])
  const others = [
    '// text.slice(parseBlock(text).end) gives the original',
    ' * a decision line added to a plan ## Log in the same diff',
    "  rule: 'without an owner decision line in a plan ## Log in the same change',",
    '  const read = readPlan(text)',
  ]
  for (const line of others) expect(reads(line)).toEqual([])
})
