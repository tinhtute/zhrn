#!/usr/bin/env bun
// Deterministic pi --mode rpc fixture. It implements only the records the adapter uses.
let busy = false
for (const arg of process.argv.slice(2)) {
  if (arg === '--mode') continue
}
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
    if (type === 'prompt' || type === 'steer' || type === 'follow_up') {
      busy = true
      console.log(JSON.stringify({ type: 'agent_start' }))
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: { disposition: type === 'prompt' ? 'started' : 'queued' } }))
      busy = false
      console.log(JSON.stringify({ type: 'agent_settled' }))
    } else if (type === 'get_state') {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: { busy } }))
    } else if (type === 'abort') {
      busy = false
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: true, data: {} }))
    } else {
      console.log(JSON.stringify({ id: command.id, type: 'response', command: type, success: false, error: `unsupported ${type}` }))
    }
  }
}

export {}
