// Speaks just enough of Claude Code's stream-json protocol (as the Agent SDK drives it) for the chat flow.
const { writeFileSync } = require('node:fs')
const readline = require('node:readline')

const out = (m) => process.stdout.write(JSON.stringify(m) + '\n')
const resumed = process.argv.join(' ').match(/--resume[= ](\S+)/)?.[1]
// The real CLI keeps the id of the session it resumes.
const base = { session_id: resumed ?? '11111111-2222-4333-8444-555555555555', parent_tool_use_id: null }
const account = (process.env.CLAUDE_CONFIG_DIR || '').split('/').pop()
let turn = 0
let tool = ''
let asked = ''
let rules = []
let busy = false
const queued = []
const state = (value) => out({ type: 'system', subtype: 'session_state_changed', state: value, ...base })
const lifecycle = (uuid, value) => out({ type: 'command_lifecycle', command_uuid: uuid, state: value, ...base })

// The e2e writes the percentage to report; without it there are no plan limits.
const usage = () => {
  try {
    const percent = Number(require('node:fs').readFileSync(require('node:path').join(process.env.FANOUT_SESSIONS_DIR, 'usage'), 'utf8'))
    return { rate_limits_available: true, rate_limits: { five_hour: { utilization: percent, resets_at: new Date(Date.now() + 3600000).toISOString() } } }
  } catch {
    return { rate_limits_available: false, rate_limits: null }
  }
}
const say = (text) => {
  const id = `msg_${++turn}`
  out({ type: 'stream_event', ...base, event: { type: 'message_start', message: { id } } })
  out({ type: 'stream_event', ...base, event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } })
  out({ type: 'stream_event', ...base, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } })
  out({ type: 'assistant', ...base, message: { id, role: 'assistant', content: [{ type: 'text', text }] } })
}
const done = () => {
  out({ type: 'result', subtype: 'success', is_error: false, result: 'ok', ...base })
  state('idle')
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line)
  if (m.type === 'control_request') {
    if (m.request.subtype === 'apply_flag_settings') rules = m.request.settings.permissions.allow
    if (m.request.subtype === 'get_usage') return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: usage() } })
    const response = m.request.subtype === 'initialize'
      ? { commands: [{ name: 'clear', description: 'Start over', argumentHint: '' }, { name: 'model', description: 'Set the model', argumentHint: '<model>' }], models: [{ value: 'opus', displayName: 'Opus', description: 'Big' }] }
      : {}
    if (m.request.subtype === 'interrupt') {
      for (const uuid of queued.splice(0)) lifecycle(uuid, 'cancelled')
      out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { still_queued: [] } } })
      busy = false
      out({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming', errors: [], ...base })
      return state('idle')
    }
    return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } })
  }
  if (m.type === 'control_response') {
    const allowed = m.response.response.behavior === 'allow'
    if (asked === 'Bash') {
      out({ type: 'user', ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: allowed ? 'ok' : 'Denied', is_error: !allowed }] } })
      say(`Tests ran. Saved rules here: ${rules.join(', ') || 'none'}.`)
      return done()
    }
    if (allowed) writeFileSync('chat-made.txt', 'made by chat\n')
    out({ type: 'user', ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: allowed ? 'File written' : 'Denied', is_error: !allowed }] } })
    say(allowed ? 'I made the file.' : 'I left it alone.')
    return done()
  }
  if (m.type !== 'user') return
  if (busy) {
    queued.push(m.uuid)
    return lifecycle(m.uuid, 'queued')
  }
  state('running')
  const blocks = typeof m.message.content === 'string' ? [{ type: 'text', text: m.message.content }] : m.message.content
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('')
  const images = blocks.filter((b) => b.type === 'image')
  if (text === '/clear') {
    out({ type: 'conversation_reset', trigger: 'clear', new_conversation_id: base.session_id, ...base })
    return done()
  }
  out({ type: 'system', subtype: 'init', ...base, model: 'fake-model' })
  if (text === 'take your time') {
    busy = true
    return
  }
  if (images.length) {
    say(`Got ${images.length} image(s): ${images.map((b) => b.source.media_type).join(', ')}.`)
    return done()
  }
  if (text === 'run the tests') {
    tool = `toolu_${turn + 1}`
    asked = 'Bash'
    const command = { command: 'npm test' }
    out({ type: 'assistant', ...base, message: { id: `msg_${++turn}`, role: 'assistant', content: [{ type: 'tool_use', id: tool, name: 'Bash', input: command }] } })
    const suggestion = { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'npm test *' }] }
    return out({ type: 'control_request', request_id: `perm_${turn}`, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: command, tool_use_id: tool, permission_suggestions: [suggestion] } })
  }
  if (text === 'where were we') {
    say(`Resumed ${resumed}.`)
    return done()
  }
  if (text === 'show code') {
    say('## The fix\n\nRead the **file** first, then run `npm test`.\n\n```ts\nconst answer: number = 42\n```\n\n| File | Change |\n| --- | --- |\n| a.ts | new |\n\n' + Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long reply.`).join('\n\n'))
    return done()
  }
  if (text !== 'make a file') {
    say(`**Hello** from account-dir: ${account}.`)
    return done()
  }
  tool = `toolu_${turn + 1}`
  asked = 'Write'
  const input = { file_path: `${process.cwd()}/chat-made.txt`, content: 'made by chat\n' }
  out({ type: 'assistant', ...base, message: { id: `msg_${++turn}`, role: 'assistant', content: [{ type: 'tool_use', id: tool, name: 'Write', input }] } })
  out({ type: 'control_request', request_id: `perm_${turn}`, request: { subtype: 'can_use_tool', tool_name: 'Write', input, tool_use_id: tool } })
})
