import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** What the terminal adapters (herdr, rex) share: the stub agent, the session id rule, typed text and turns. */

/** The deterministic stand-in agent; a compiled zhrn has no tests/ tree, so --agent-cmd is then required. */
export const STUB_AGENT = resolve(import.meta.dir, '..', '..', 'tests', 'fixtures', 'stub-agent')

export const SAFE_SESSION = /^[A-Za-z0-9._-]+$/

/**
 * Text typed into a terminal as one line. A newline or carriage return would end the line early, and a
 * control character such as ^C or ^U would act on the terminal (kill the agent, or discard what was typed
 * so the rest runs in a shell), so each becomes a space.
 */
export const oneLine = (text: string): string => text.replace(/\r\n|[\u0000-\u001f\u007f]/g, ' ')

/** User turns the agent persisted: lines of .zhrn-stub/<session>.turns under its cwd, as the stub writes them. */
export function stubTurns(cwd: string, sessionId: string): number {
  const file = join(cwd, '.zhrn-stub', `${sessionId}.turns`)
  if (!existsSync(file)) return 0
  return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '').length
}

/**
 * Bytes a terminal in canonical mode keeps of one typed line: Linux's 4096-byte line buffer and macOS's
 * MAX_CANON of 1024, each less the line end. The rest of a longer line is cut, so the adapters refuse it.
 */
export const MAX_TYPED_BYTES = process.platform === 'darwin' ? 1023 : 4095

/** text as one typed line (oneLine); throws, naming what, when the line is longer than MAX_TYPED_BYTES. */
export function typedLine(text: string, what: string): string {
  const line = oneLine(text)
  const bytes = Buffer.byteLength(line)
  if (bytes > MAX_TYPED_BYTES) throw new Error(`${what} is ${bytes} bytes; a terminal line holds at most ${MAX_TYPED_BYTES}, and the rest would be cut`)
  return line
}
