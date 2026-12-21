// fast-check properties of the base manifest codec (cli/src/installer/manifest.ts):
// serialize → parse round trip, byte-identical output whatever the map's insertion order,
// and garbage input refused only with ManifestError. Coverage: property, sampled, real code.

import { array, constantFrom, dictionary, jsonValue, oneof, property, string, tuple, uint8Array } from 'fast-check'
import type * as Manifest from '../../../src/installer/manifest'
import type { Prop } from '../_lib/fc'

type ManifestModule = Pick<typeof Manifest, 'parseBaseManifest' | 'serializeBaseManifest' | 'ManifestError'>

const text = string({ maxLength: 12 })
const files = dictionary(oneof(text, constantFrom('AGENTS.md', '.monows/WORKFLOW.md', 'docs/playbooks/a.md')), text, { maxKeys: 6 })
const enc = (s: string): Uint8Array => new TextEncoder().encode(s)

const garbage = oneof(uint8Array({ maxLength: 24 }), jsonValue().map((v) => enc(JSON.stringify(v) ?? 'null')),
  tuple(array(jsonValue(), { maxLength: 3 })).map(([f]) => enc(JSON.stringify({ zhrn_version: 'v', installed_at: 't', files: f }))))

function shapeMessage(m: ManifestModule): string {
  try {
    m.parseBaseManifest(enc('{}'))
  } catch (error) {
    if (error instanceof m.ManifestError) return error.message
  }
  return 'no refusal for {}'
}

function refuses(m: ManifestModule, bytes: Uint8Array): boolean {
  try {
    m.parseBaseManifest(bytes)
    return true
  } catch (error) {
    return error instanceof m.ManifestError
  }
}

export function manifestProps(m: ManifestModule): Record<string, Prop> {
  return {
    // parse(serialize(v, t, files)) gives back v, t and every entry.
    roundTrip: property(text, text, files, (version, at, entries) => {
      const map = new Map(Object.entries(entries))
      const back = m.parseBaseManifest(enc(m.serializeBaseManifest(version, at, map)))
      return back.zhrnVersion === version && back.installedAt === at && back.files.size === map.size &&
        [...map].every(([k, v]) => back.files.get(k) === v)
    }),
    // The bytes do not depend on insertion order, so a re-serialized manifest never shows a spurious diff.
    canonical: property(files, (entries) => {
      const pairs = Object.entries(entries)
      return m.serializeBaseManifest('v', 't', new Map(pairs)) === m.serializeBaseManifest('v', 't', new Map(pairs.reverse()))
    }),
    // Any bytes either parse or throw ManifestError.
    refusesCleanly: property(garbage, (bytes) => refuses(m, bytes)),
    // null-manifest: a manifest holding null (or any non-object root) is refused with the message {} gets.
    refusesNull: property(constantFrom('null', ' null\n', '[]', '7', '"s"'), (raw) => {
      try {
        m.parseBaseManifest(enc(raw))
        return false
      } catch (error) {
        return error instanceof m.ManifestError && error.message === shapeMessage(m)
      }
    }),
    // Not vacuous: a map with two entries in reverse order is serialized sorted.
    nonVacuous: property(constantFrom(0), () =>
      m.serializeBaseManifest('v', 't', new Map([['b', '2'], ['a', '1']])).indexOf('"a"') < m.serializeBaseManifest('v', 't', new Map([['b', '2'], ['a', '1']])).indexOf('"b"')),
  }
}
