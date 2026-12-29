// A mutant of one real source module, for a fast-check broken variant: the file
// is copied to a temp directory with its relative imports pointed back at cli/src,
// the mutations are applied (each must match once), and the copy is imported.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { EXIT_PASS, EXIT_SPEC, EXIT_VIOLATION, runProps, type Prop } from './fc'
import { CLI, mutate, readSource, SpecError, type Mutation } from './source'

export async function mutant<T>(rel: string, mutations: readonly Mutation[]): Promise<T> {
  const srcDir = dirname(join(CLI, rel))
  const text = readSource(rel).replace(/(from\s+|import\()'(\.{1,2}\/[^']+)'/g, (_m, lead: string, spec: string) => `${lead}'${join(srcDir, spec)}'`)
  const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-mutant-'))
  try {
    const file = join(dir, basename(rel))
    writeFileSync(file, mutate(text, mutations, rel))
    return (await import(file)) as T
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A broken variant with several mutants: each must fail on its own, so this exits 10 only when every one does. */
export async function mainMutants<T>(rel: string, mutations: readonly Mutation[], props: (m: T) => Record<string, Prop>, runs: number): Promise<never> {
  try {
    for (const mutation of mutations) {
      if ((await runProps(props(await mutant<T>(rel, [mutation])), runs)) === EXIT_VIOLATION) continue
      console.log(`not caught: ${mutation[0]} -> ${mutation[1]}`)
      process.exit(EXIT_PASS)
    }
  } catch (error) {
    if (!(error instanceof SpecError)) throw error
    console.error(`spec error: ${error.message}`)
    process.exit(EXIT_SPEC)
  }
  process.exit(EXIT_VIOLATION)
}
