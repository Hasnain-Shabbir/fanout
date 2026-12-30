import { randomUUID } from 'node:crypto'
import type { CanUseTool, Options, PermissionResult, PermissionUpdate, SDKUserMessage, query } from '@anthropic-ai/claude-agent-sdk'
import type { ChatAnswer, ChatEvent, ChatMenu, ChatMode } from '../../shared/chat'
import type { ChatImage } from '../../shared/chatImages'
import { describeTool, questionsOf } from './describe'
import { createNormalizer } from './normalize'

export type QueryFn = typeof query

export interface ChatStart {
  projectId: string
  cwd: string
  binary: string
  env: Record<string, string>
  model?: string
  resume?: string
}

interface Pending {
  resolve: (r: PermissionResult) => void
  input: Record<string, unknown>
  suggestions: PermissionUpdate[]
}

interface Chat {
  projectId: string
  cwd: string
  push: (m: SDKUserMessage | null) => void
  abort: AbortController
  query: ReturnType<QueryFn>
  pending: Map<string, Pending>
  working: boolean
  tasks: Set<string>
}

/** A queue the SDK reads user messages from; `null` ends the input, which ends the session. */
function inputQueue() {
  const items: (SDKUserMessage | null)[] = []
  let wake: (() => void) | null = null
  return {
    push(m: SDKUserMessage | null) {
      items.push(m)
      wake?.()
    },
    async *read(): AsyncGenerator<SDKUserMessage> {
      for (;;) {
        while (items.length === 0) await new Promise<void>((r) => (wake = r))
        const m = items.shift()!
        if (m === null) return
        yield m
      }
    }
  }
}

/** One Agent SDK query per chat tab. Holds the pending permission requests; never logs or stores conversation text. */
export class ChatManager {
  private chats = new Map<string, Chat>()

  constructor(
    private load: () => Promise<QueryFn>,
    private onEvent: (id: string, e: ChatEvent) => void,
    private onAttention: (projectId: string, cwd: string, kind: 'needs-input' | 'finished') => void
  ) {}

  async start(opts: ChatStart): Promise<string> {
    const run = await this.load()
    const id = `chat-${randomUUID()}`
    const input = inputQueue()
    const abort = new AbortController()
    const pending = new Map<string, Pending>()

    const canUseTool: CanUseTool = (toolName, toolInput, o) =>
      new Promise<PermissionResult>((resolve) => {
        const reqId = randomUUID()
        const questions = toolName === 'AskUserQuestion' ? questionsOf(toolInput) : undefined
        // Only rules kept in memory: "allow for this session" must not write to any settings file.
        const suggestions = (o.suggestions ?? []).map((s) => ({ ...s, destination: 'session' as const }))
        pending.set(reqId, { resolve, input: toolInput, suggestions })
        o.signal.addEventListener('abort', () => {
          if (!pending.delete(reqId)) return
          this.onEvent(id, { type: 'requestDone', id: reqId })
          resolve({ behavior: 'deny', message: 'Cancelled' })
        })
        this.onEvent(id, { type: 'request', request: { id: reqId, toolName, ...describeTool(toolName, toolInput, opts.cwd), questions, canAlways: !questions && suggestions.length > 0 } })
        this.onAttention(opts.projectId, opts.cwd, 'needs-input')
      })

    const options: Options = {
      cwd: opts.cwd,
      // Without this the CLI does not say when it is running or idle.
      env: { ...opts.env, CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' },
      pathToClaudeCodeExecutable: opts.binary,
      // The same behaviour and settings files as `claude` in a terminal.
      systemPrompt: { type: 'preset', preset: 'claude_code' },
      settingSources: ['user', 'project', 'local'],
      includePartialMessages: true,
      permissionMode: 'default',
      canUseTool,
      abortController: abort,
      ...(opts.model ? { model: opts.model } : {}),
      ...(opts.resume ? { resume: opts.resume } : {})
    }
    const chat: Chat = { projectId: opts.projectId, cwd: opts.cwd, push: input.push, abort, pending, working: false, tasks: new Set(), query: run({ prompt: input.read(), options }) }
    this.chats.set(id, chat)
    void this.consume(id, chat)
    return id
  }

  private async consume(id: string, chat: Chat): Promise<void> {
    const normalize = createNormalizer(chat.cwd)
    let failure = ''
    try {
      for await (const message of chat.query) {
        if (!this.chats.has(id)) return
        for (const e of normalize(message)) {
          if (e.type === 'task') chat.tasks.add(e.task.id)
          if (e.type === 'taskDone') chat.tasks.delete(e.id)
          if (e.type === 'state') {
            if (e.state === 'idle' && chat.working) this.onAttention(chat.projectId, chat.cwd, 'finished')
            chat.working = e.state === 'working'
          }
          this.onEvent(id, e)
        }
      }
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    }
    if (!this.chats.delete(id)) return
    if (failure) this.onEvent(id, { type: 'item', item: { kind: 'notice', id: `${id}-end`, text: failure, error: true } })
    this.onEvent(id, { type: 'state', state: 'ended' })
  }

  private get(id: string): Chat {
    const chat = this.chats.get(id)
    if (!chat) throw new Error('This chat has ended. Start a new one.')
    return chat
  }

  send(id: string, text: string, images: ChatImage[] = []): void {
    const chat = this.get(id)
    const uuid = randomUUID()
    chat.working = true
    this.onEvent(id, { type: 'item', item: { kind: 'user', id: uuid, text, ...(images.length ? { images } : {}) } })
    this.onEvent(id, { type: 'state', state: 'working' })
    const content = images.length
      ? [...images.map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mediaType, data: i.data } })), ...(text ? [{ type: 'text' as const, text }] : [])]
      : text
    chat.push({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null, uuid, origin: { kind: 'human' } })
  }

  /** Asked each time the menu opens: skills can appear during a session. */
  async menu(id: string): Promise<ChatMenu> {
    const { query } = this.get(id)
    const [commands, models] = await Promise.all([query.supportedCommands(), query.supportedModels()])
    return {
      commands: commands.filter((c) => !c.name.startsWith('__')).map((c) => ({ name: c.name, description: c.description, argumentHint: c.argumentHint })),
      models: models.map((m) => ({ value: m.value, label: m.displayName, description: m.description }))
    }
  }

  answer(id: string, requestId: string, a: ChatAnswer): void {
    const chat = this.get(id)
    const p = chat.pending.get(requestId)
    if (!p) return
    chat.pending.delete(requestId)
    if (a.behavior === 'deny') p.resolve({ behavior: 'deny', message: 'The user denied this.' })
    else
      p.resolve({
        behavior: 'allow',
        updatedInput: a.answers ? { ...p.input, answers: a.answers } : p.input,
        ...(a.behavior === 'session' ? { updatedPermissions: p.suggestions } : {})
      })
    this.onEvent(id, { type: 'requestDone', id: requestId })
  }

  /** Stop means everything: the current turn, the messages waiting behind it and running subagents. */
  async interrupt(id: string): Promise<void> {
    const chat = this.get(id)
    const tasks = [...chat.tasks]
    // The SDK passes `cancelQueued` through but does not declare it.
    await (chat.query as unknown as { interrupt: (o: { cancelQueued: boolean }) => Promise<unknown> }).interrupt({ cancelQueued: true })
    // A task may already have ended with the turn.
    await Promise.all(tasks.map((t) => chat.query.stopTask(t).catch(() => {})))
  }

  async setMode(id: string, mode: ChatMode): Promise<void> {
    await this.get(id).query.setPermissionMode(mode)
  }

  close(id: string): void {
    const chat = this.chats.get(id)
    if (!chat) return
    this.chats.delete(id)
    for (const p of chat.pending.values()) p.resolve({ behavior: 'deny', message: 'The chat was closed.' })
    chat.push(null)
    chat.abort.abort()
  }

  closeFor(cwd: string): void {
    for (const [id, c] of this.chats) if (c.cwd === cwd) this.close(id)
  }

  closeAll(): void {
    for (const id of [...this.chats.keys()]) this.close(id)
  }
}
