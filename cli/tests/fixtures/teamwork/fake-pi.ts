#!/usr/bin/env bun
// Deterministic pi --mode rpc fixture. It implements only the records the adapter uses,
// with file-backed session entries so pickup tests cross process restarts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const sessionIndex = args.indexOf('--session-id')
const sessionId = sessionIndex >= 0 ? args[sessionIndex + 1] ?? 'default' : 'default'
const stateDir = process.env.FAKE_PI_STATE_DIR ?? join(process.cwd(), '.fake-pi-state')
mkdirSync(stateDir, { recursive: true })
const stateFile = join(stateDir, `${sessionId.replace(/[^A-Za-z0-9._-]/g, '_')}.json`)

interface FakeEntry {
  type: 'message'
  id: string
  parentId: string | null
  timestamp: string
  message: { role: 'user'; content: [{ type: 'text'; text: string }] }
}

let entries: FakeEntry[] = []
if (existsSync(stateFile)) {
  try {
    entries = JSON.parse(readFileSync(stateFile, 'utf8')) as FakeEntry[]
  } catch {
    entries = []
  }
}

function saveEntries(): void {
  writeFileSync(stateFile, JSON.stringify(entries))
}

function appendUserMessage(text: string): void {
  const previous = entries.at(-1)
  const persistedText = text.startsWith('transform:') ? `transformed ${text.slice('transform:'.length)}` : text
  entries.push({
    type: 'message',
    id: `entry-${entries.length + 1}`,
    parentId: previous?.id ?? null,
    timestamp: new Date(0).toISOString(),
    message: { role: 'user', content: [{ type: 'text', text: persistedText }] },
  })
  saveEntries()
}

let busy = false
const decoder = new TextDecoder()
let buffered = ''
for await (const chunk of Bun.stdin.stream()) {
  buffered += decoder.decode(chunk)
  const lines = buffered.split('\n')
  buffered = lines.pop() ?? ''
  for (const line of lines) {
    if (!line.trim()) continue
    const command = JSON.parse(line)
    const type = command.type
    const message = String(command.message ?? '')
    // Test hooks keyed by message prefix: fail: answers success:false, silent: never answers,
    // exit: ends the process mid-command, hold: leaves the agent streaming until abort.
    if (message.startsWith('fail:')) {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: false, error: 'fixture refused' }))
    } else if (message.startsWith('silent:')) {
      continue
    } else if (message.startsWith('exit:')) {
      process.exit(3)
    } else if (type === 'prompt' || type === 'steer' || type === 'follow_up') {
      appendUserMessage(message)
      busy = true
      console.log(JSON.stringify({ type: 'agent_start' }))
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: { disposition: type === 'prompt' ? 'started' : 'queued' } }))
      if (!message.startsWith('hold:')) {
        busy = false
        console.log(JSON.stringify({ type: 'agent_settled' }))
      }
    } else if (type === 'get_state') {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: { isStreaming: busy, isCompacting: false, pendingMessageCount: 0 } }))
    } else if (type === 'get_entries') {
      const leafId = entries.at(-1)?.id ?? null
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: { entries, leafId } }))
    } else if (type === 'abort') {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: {} }))
      if (busy) console.log(JSON.stringify({ type: 'agent_settled' }))
      busy = false
    } else {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: false, error: `unsupported ${type}` }))
    }
  }
}

export {}
