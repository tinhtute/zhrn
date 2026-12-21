// A mutant of one real source module, for a fast-check broken variant: the file
// is copied to a temp directory with its relative imports pointed back at cli/src,
// the mutations are applied (each must match once), and the copy is imported.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { CLI, mutate, readSource, type Mutation } from './source'

export async function mutant<T>(rel: string, mutations: readonly Mutation[]): Promise<T> {
  const srcDir = dirname(join(CLI, rel))
  const text = readSource(rel).replace(/(from\s+|import\()'(\.{1,2}\/[^']+)'/g, (_m, lead: string, spec: string) => `${lead}'${join(srcDir, spec)}'`)
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-formal-mutant-'))
  try {
    const file = join(dir, basename(rel))
    writeFileSync(file, mutate(text, mutations, rel))
    return (await import(file)) as T
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
