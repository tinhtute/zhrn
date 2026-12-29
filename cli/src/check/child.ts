// The one child runner of `zstack-cli check proof` and `zstack-cli check formal`, on Effect's process module.
// Nothing under src/plan may import it: Effect stays out of the latency-gated `zstack-cli plan` path.

import { layer as spawner } from '@effect/platform-bun/BunChildProcessSpawner'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Stream from 'effect/Stream'
import * as ChildProcess from 'effect/process/ChildProcess'
import { statSync } from 'node:fs'
import { constants } from 'node:os'

/** On a timeout the group gets SIGTERM, then SIGKILL if it has not closed this many ms later. */
export const KILL_GRACE_MS = 3000

export type Run = { code: number | null; signal: NodeJS.Signals | null; timedOut: boolean; spawnError: boolean; out: string }

// The spawner reads the file system only for a `cwd` option, which no caller passes.
const platform = spawner.pipe(Layer.provide([FileSystem.layerNoop({}), Path.layer]))

/** Runs argv in its own process group, output merged as it arrives; a timeout (0: none) kills the group. A failed spawn throws. */
export async function runChild(argv: string[], timeoutSec: number): Promise<Run> {
  const tool = Bun.which(argv[0] as string)
  // The shell would run an empty file and call it a success.
  const run: Run = { code: null, signal: null, timedOut: false, spawnError: tool === null || statSync(tool).size === 0, out: '' }
  if (run.spawnError) return run
  const chunks: Uint8Array[] = []
  let pid: number | undefined
  const killGroup = (signal: NodeJS.Signals) => {
    try {
      if (pid !== undefined) process.kill(-pid, signal)
    } catch {
      // the group is already gone
    }
  }
  // An interrupt of zstack-cli itself is forwarded, or the group would outlive it. The handlers
  // are set before the spawn: a signal in between would kill zstack-cli alone.
  const forward = (signal: NodeJS.Signals) => {
    killGroup(signal)
    process.exit(128 + constants.signals[signal])
  }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  for (const signal of signals) process.on(signal, forward)
  // An unref'd child that closed its output leaves nothing for Bun to wait on: without this,
  // zstack-cli would exit 0 before the child does, and print no result.
  const alive = setInterval(() => {}, 2 ** 30)
  const program = Effect.gen(function* () {
    // The shell puts both streams on one pipe before argv starts: merging two pipes here loses their order.
    const child = yield* ChildProcess.make('/bin/sh', ['-c', 'exec "$@" 2>&1', 'sh', ...argv], { stdin: 'inherit', stderr: 'inherit' })
    pid = child.pid
    // Effect ends what is left of a group once its leader exits; unref leaves a background job alone.
    yield* child.unref
    const output = Stream.runForEach(child.stdout, (chunk) => Effect.sync(() => chunks.push(chunk)))
    const closed = yield* Effect.forkChild(Effect.all([child.exitStatus, output], { concurrency: 'unbounded' }))
    const within = (ms: number) => Effect.map(Effect.timeoutOption(Fiber.join(closed), ms), Option.isSome)
    if (!(yield* within(timeoutSec > 0 ? timeoutSec * 1000 : Infinity))) {
      run.timedOut = true
      killGroup('SIGTERM')
      if (!(yield* within(KILL_GRACE_MS))) killGroup('SIGKILL')
    }
    const [status] = yield* Fiber.join(closed)
    if (status._tag === 'Exited') run.code = status.code
    else run.signal = status.signal as NodeJS.Signals
  })
  try {
    await Effect.runPromise(Effect.scoped(program).pipe(Effect.provide(platform)))
  } finally {
    clearInterval(alive)
    for (const signal of signals) process.off(signal, forward)
  }
  return { ...run, out: Buffer.concat(chunks).toString() }
}
