// Builds the file a model checker runs from a `.tlats` or `.qnt` check file
// (plan formal-gate, R10). Usage: bun --bun assemble.ts <check-file> <out-dir>
// Prints the path written. Exit 0 built; 40 a directive failed (SpecError); 2 usage.
//
// Directives are `// @name args` lines; they are dropped from the output.
//   @base <file>               start from a sibling check file (a broken variant names its pass file)
//   @mutate ["from", "to"]     replace one occurrence in the assembled text; must match exactly once
//   @any T1 T2 ...             (.tlats) declare `type T = any` for types the extracted code names
//   @decl <cli-rel-path> n...  (.tlats) extract these top-level declarations from a source file
//   @section <cli-rel-path> ["start", "end"]  (.tlats) extract the lines from start up to end
//   @local-only <reason>       read by the pilot script, ignored here
//   @quint <args>              read by the pilot script, ignored here
// A .tlats file becomes <stem>.tla.ts: types, extracted code (without `export`, so
// only the harness's exports are actions and invariants for TLA-ts), harness body.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { decl, mutate, section, SpecError, type Mutation } from './source'

interface Parsed {
  any: string[]
  extracts: string[]
  mutations: Mutation[]
  body: string
}

const DIRECTIVE = /^\/\/\s*@([a-z-]+)\s*(.*)$/

function jsonPair(arg: string, where: string): [string, string] {
  try {
    const v: unknown = JSON.parse(arg)
    if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string')) return [v[0] as string, v[1] as string]
  } catch {
    // fall through
  }
  throw new SpecError(`${where}: expected a JSON array of two strings, got ${arg}`)
}

function parse(file: string, seen: Set<string> = new Set()): Parsed {
  if (seen.has(file)) throw new SpecError(`${file}: @base cycle`)
  seen.add(file)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    throw new SpecError(`cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`)
  }
  let out: Parsed = { any: [], extracts: [], mutations: [], body: '' }
  const body: string[] = []
  for (const line of text.split('\n')) {
    const d = DIRECTIVE.exec(line)
    if (d === null) {
      body.push(line)
      continue
    }
    const [, name, arg = ''] = d
    const where = `${basename(file)} @${name}`
    switch (name) {
      case 'base': {
        const base = parse(join(dirname(file), arg.trim()), seen)
        out = { any: [...base.any, ...out.any], extracts: [...base.extracts, ...out.extracts], mutations: [...base.mutations, ...out.mutations], body: base.body }
        break
      }
      case 'mutate':
        out.mutations.push(jsonPair(arg, where))
        break
      case 'any':
        out.any.push(...arg.split(/\s+/).filter((x) => x !== ''))
        break
      case 'decl': {
        const [rel, ...names] = arg.split(/\s+/).filter((x) => x !== '')
        if (rel === undefined || names.length === 0) throw new SpecError(`${where}: needs a path and at least one name`)
        for (const n of names) out.extracts.push(decl(rel, n))
        break
      }
      case 'section': {
        const sp = arg.indexOf(' ')
        if (sp === -1) throw new SpecError(`${where}: needs a path and ["start", "end"]`)
        const [start, end] = jsonPair(arg.slice(sp + 1).trim(), where)
        out.extracts.push(section(arg.slice(0, sp), start, end))
        break
      }
      case 'local-only':
      case 'quint':
        break
      default:
        throw new SpecError(`${where}: unknown directive`)
    }
  }
  const own = body.join('\n').trim()
  const commentOnly = own.split('\n').every((l) => l.trim() === '' || l.trim().startsWith('//'))
  if (own !== '' && !(commentOnly && out.body !== '')) {
    if (out.body !== '') throw new SpecError(`${basename(file)}: a file with @base holds directives and comments only`)
    out.body = own
  }
  return out
}

/** The assembled text, mutations applied. */
export function assemble(file: string): { text: string; ext: 'qnt' | 'tla.ts' } {
  const p = parse(file)
  if (p.body === '') throw new SpecError(`${basename(file)}: no harness body`)
  if (file.endsWith('.qnt')) {
    if (p.any.length > 0 || p.extracts.length > 0) throw new SpecError(`${basename(file)}: @any, @decl and @section are for .tlats only`)
    return { text: `${mutate(p.body, p.mutations, basename(file))}\n`, ext: 'qnt' }
  }
  if (!file.endsWith('.tlats')) throw new SpecError(`${basename(file)}: not a .tlats or .qnt file`)
  const types = p.any.map((t) => `type ${t} = any`)
  const code = p.extracts.map((x) => x.replace(/^export\s+/gm, ''))
  const text = [...types, ...code, p.body].join('\n\n')
  return { text: `${mutate(text, p.mutations, basename(file))}\n`, ext: 'tla.ts' }
}

if (import.meta.main) {
  const [file, outDir] = process.argv.slice(2)
  if (file === undefined || outDir === undefined) {
    console.error('usage: bun --bun assemble.ts <check-file> <out-dir>')
    process.exit(2)
  }
  try {
    const { text, ext } = assemble(file)
    mkdirSync(outDir, { recursive: true })
    const out = join(outDir, `${basename(file).replace(/\.(tlats|qnt)$/, '')}.${ext}`)
    writeFileSync(out, text)
    console.log(out)
  } catch (error) {
    if (!(error instanceof SpecError)) throw error
    console.error(`spec error: ${error.message}`)
    process.exit(40)
  }
}
