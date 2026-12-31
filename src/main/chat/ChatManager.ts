import { randomUUID } from 'node:crypto'
import type { CanUseTool, Options, PermissionResult, SDKUserMessage, query } from '@anthropic-ai/claude-agent-sdk'
import type { ChatAnswer, ChatEvent, ChatMenu, ChatMode } from '../../shared/chat'
import { allowSettings, offerAllow, type ChatAllow } from '../../shared/chatAllow'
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
  toolName: string
  /** What "Always allow" remembers. */
  add?: ChatAllow
}

/** The saved "Always allow" list of a project. */
export interface AllowMemory {
  get: (projectId: string) => ChatAllow
  add: (projectId: string, allow: ChatAllow) => void
}

interface Chat {
  projectId: string
  cwd: string
  push: (m: SDKUserMessage | null) => void
  abort: AbortController
  query: ReturnType<QueryFn>
  pending: Map<string, Pending>
  working: boolean
  /** Claude Code itself reports a turn under way; `working` is already true while a message is still on its way. */
  running: boolean
  tasks: Set<string>
  mode: ChatMode
  /** The mode still to be told to the renderer, which only listens once the tab is mounted. */
  announce?: ChatMode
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
    private onAttention: (projectId: string, cwd: string, kind: 'needs-input' | 'finished') => void,
    private memory: AllowMemory
  ) {}

  async start(opts: ChatStart): Promise<string> {
    const run = await this.load()
    const id = `chat-${randomUUID()}`
    const input = inputQueue()
    const abort = new AbortController()
    const pending = new Map<string, Pending>()

    const saved = this.memory.get(opts.projectId)
    const mode: ChatMode = saved.edits ? 'acceptEdits' : 'default'

    const canUseTool: CanUseTool = (toolName, toolInput, o) =>
      new Promise<PermissionResult>((resolve) => {
        // Claude Code marks some asks as ones a person must see each time.
        const once = !!(o.suppressAlwaysAllowRule || o.autoModeUnchecked || o.defaultToNo)
        const command = toolName === 'Bash' ? toolInput.command : undefined
        if (!once && typeof command === 'string' && this.memory.get(opts.projectId).commands.includes(command)) return resolve({ behavior: 'allow', updatedInput: toolInput })
        const reqId = randomUUID()
        const questions = toolName === 'AskUserQuestion' ? questionsOf(toolInput) : undefined
        const offer = once || questions || toolName === 'ExitPlanMode' ? null : offerAllow(toolName, toolInput, o.suggestions ?? [], opts.cwd)
        pending.set(reqId, { resolve, input: toolInput, toolName, add: offer?.add })
        o.signal.addEventListener('abort', () => {
          if (!pending.delete(reqId)) return
          this.onEvent(id, { type: 'requestDone', id: reqId })
          resolve({ behavior: 'deny', message: 'Cancelled' })
        })
        this.onEvent(id, { type: 'request', request: { id: reqId, toolName, ...describeTool(toolName, toolInput, opts.cwd), questions, always: offer?.label } })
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
      permissionMode: mode,
      canUseTool,
      abortController: abort,
      ...(opts.model ? { model: opts.model } : {}),
      ...(opts.resume ? { resume: opts.resume } : {})
    }
    const chat: Chat = { projectId: opts.projectId, cwd: opts.cwd, push: input.push, abort, pending, working: false, running: false, tasks: new Set(), mode, ...(saved.edits ? { announce: mode } : {}), query: run({ prompt: input.read(), options }) }
    this.chats.set(id, chat)
    // Sent before the first message, over stdin: inline `settings` would show on the command line.
    if (saved.rules.length || saved.folders.length) void this.apply(chat, saved)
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
            chat.working = chat.running = e.state === 'working'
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
    if (chat.announce) this.onEvent(id, { type: 'mode', mode: chat.announce })
    delete chat.announce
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

  async answer(id: string, requestId: string, a: ChatAnswer): Promise<void> {
    const chat = this.get(id)
    const p = chat.pending.get(requestId)
    if (!p) return
    chat.pending.delete(requestId)
    this.onEvent(id, { type: 'requestDone', id: requestId })
    if (a.behavior === 'deny') return p.resolve({ behavior: 'deny', message: 'The user denied this.' })
    if (a.behavior === 'always' && p.add) {
      this.memory.add(chat.projectId, p.add)
      // In force before the tool runs, so the next ask of the same kind never comes.
      await this.refresh(chat.projectId, p.add.edits)
    }
    // Approving a plan leaves plan mode for "ask", unless edits are saved as allowed.
    const edits = p.toolName === 'ExitPlanMode' && this.memory.get(chat.projectId).edits
    p.resolve({
      behavior: 'allow',
      updatedInput: a.answers ? { ...p.input, answers: a.answers } : p.input,
      ...(edits ? { updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] } : {})
    })
    if (edits) this.modeIs(id, chat, 'acceptEdits')
    else if (p.toolName === 'ExitPlanMode') chat.mode = 'default'
  }

  private apply(chat: Chat, allow: ChatAllow): Promise<unknown> {
    // An older Claude Code may refuse it; then it simply asks again.
    return Promise.resolve(chat.query.applyFlagSettings(allowSettings(allow))).catch(() => {})
  }

  private modeIs(id: string, chat: Chat, mode: ChatMode): void {
    chat.mode = mode
    this.onEvent(id, { type: 'mode', mode })
  }

  /** Hand the project's saved list to its running chats; `edits` also switches the ones that ask to edit automatically. */
  async refresh(projectId: string, edits = false): Promise<void> {
    const allow = this.memory.get(projectId)
    await Promise.all(
      [...this.chats].filter(([, c]) => c.projectId === projectId).map(async ([id, c]) => {
        await this.apply(c, allow)
        if (!edits || c.mode !== 'default') return
        await c.query.setPermissionMode('acceptEdits')
        this.modeIs(id, c, 'acceptEdits')
      })
    )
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
    const chat = this.get(id)
    await chat.query.setPermissionMode(mode)
    chat.mode = mode
    delete chat.announce
  }

  has(id: string): boolean {
    return this.chats.has(id)
  }

  working(): { id: string; projectId: string; path: string }[] {
    return [...this.chats].filter(([, c]) => c.running).map(([id, c]) => ({ id, projectId: c.projectId, path: c.cwd }))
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
