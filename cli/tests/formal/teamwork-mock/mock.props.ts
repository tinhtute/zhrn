// fast-check properties of the in-memory teamwork runtime (cli/src/teamwork/mock.ts):
// random operation sequences against a reference model of the TeamworkRuntime lifecycle
// (types.ts), written against the module so the pass check runs them on the real file and
// the broken check on a mutant of it. Coverage: property, sampled, real code.

import { array, asyncProperty, constant, constantFrom, oneof, record, sample, type Arbitrary } from 'fast-check'
import type * as Mock from '../../../src/teamwork/mock'
import { SEED, type Prop } from '../_lib/fc'

type MockModule = Pick<typeof Mock, 'MockTeamworkRuntime'>

type Op =
  | { op: 'spawn'; sid: string }
  | { op: 'send'; sid: string; kind: 'prompt' | 'steer' | 'follow_up' }
  | { op: 'stop' | 'pickup' | 'inspect'; sid: string }

/** Two session ids, so ops often hit a missing, a live and a stopped agent. */
const sid = constantFrom('s1', 's2')
const opArb: Arbitrary<Op> = oneof(
  { arbitrary: record({ op: constant('spawn' as const), sid }), weight: 2 },
  { arbitrary: record({ op: constant('send' as const), sid, kind: constantFrom('prompt' as const, 'steer' as const, 'follow_up' as const) }), weight: 3 },
  { arbitrary: record({ op: constantFrom('stop' as const, 'pickup' as const, 'inspect' as const), sid }), weight: 3 },
)
const ops = array(opArb, { minLength: 2, maxLength: 14 })

interface Model { state: 'idle' | 'stopped'; turns: number }

/** Runs ops on the real runtime and the model side by side; the first disagreement, or null. */
async function replay(m: MockModule, seq: Op[]): Promise<{ diff: string | null; refusedStoppedSend: number; pickups: number }> {
  const rt = new m.MockTeamworkRuntime()
  const model = new Map<string, Model>()
  const handle = (s: string) => ({ runtime: 'mock', name: 'n', cwd: '/', sessionId: s })
  let refusedStoppedSend = 0
  let pickups = 0
  const outcome = async (f: () => Promise<unknown>): Promise<string> => {
    try {
      await f()
      return 'ok'
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  }
  for (const o of seq) {
    const cur = model.get(o.sid)
    if (o.op === 'spawn') {
      const got = await outcome(() => rt.spawn({ name: 'n', cwd: '/', prompt: 'p', sessionId: o.sid }))
      if ((got === 'ok') !== (cur === undefined)) return { diff: `spawn ${o.sid}: ${got}`, refusedStoppedSend, pickups }
      if (cur === undefined) model.set(o.sid, { state: 'idle', turns: 1 })
    } else if (o.op === 'send') {
      const got = await outcome(() => rt.send(handle(o.sid), 'm', o.kind))
      const want = cur === undefined ? 'unknown' : cur.state === 'stopped' ? 'use pickup' : 'ok'
      if (want === 'ok' ? got !== 'ok' : !got.includes(want)) return { diff: `send ${o.sid}: want ${want}, got ${got}`, refusedStoppedSend, pickups }
      if (want === 'use pickup') refusedStoppedSend++
      if (cur !== undefined && want === 'ok') cur.turns++
    } else if (o.op === 'stop') {
      const got = await outcome(() => rt.stop(handle(o.sid)))
      if ((got === 'ok') !== (cur !== undefined)) return { diff: `stop ${o.sid}: ${got}`, refusedStoppedSend, pickups }
      if (cur !== undefined) cur.state = 'stopped'
    } else if (o.op === 'pickup') {
      const got = await outcome(() => rt.pickup(handle(o.sid), 'again'))
      const ok = cur !== undefined && cur.state === 'stopped'
      if ((got === 'ok') !== ok) return { diff: `pickup ${o.sid}: ${got}`, refusedStoppedSend, pickups }
      if (ok) {
        cur.state = 'idle'
        cur.turns++
        pickups++
      }
    }
    // After every op, inspect agrees with the model: state and persisted turns.
    for (const s of ['s1', 's2']) {
      const i = await rt.inspect(handle(s))
      const want = model.get(s)
      const same = want === undefined ? i.state === 'missing' : i.state === want.state && i.turns === want.turns
      if (!same) return { diff: `after ${o.op} ${o.sid}: ${s} inspect ${JSON.stringify(i)} vs ${JSON.stringify(want)}`, refusedStoppedSend, pickups }
    }
  }
  return { diff: null, refusedStoppedSend, pickups }
}

export function mockProps(m: MockModule): Record<string, Prop> {
  return {
    // The real runtime follows the lifecycle: spawn once, send only while live (a stopped agent
    // needs an explicit pickup), pickup only from stopped, and each accepted message is one turn.
    lifecycle: asyncProperty(ops, async (seq) => (await replay(m, seq)).diff === null) as unknown as Prop,
    // Not vacuous: over this seed's 200 sequences, a send to a stopped agent is refused in at least 10 and a pickup succeeds in at least 10.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(ops, { seed: SEED, numRuns: 200 })
      const runs = await Promise.all(batch.map((seq) => replay(m, seq)))
      return runs.filter((r) => r.refusedStoppedSend > 0).length >= 10 && runs.filter((r) => r.pickups > 0).length >= 10
    }) as unknown as Prop,
  }
}
