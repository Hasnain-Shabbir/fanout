import { CHAT_MODES, MAX_PROMPT_CHARS, type ChatAnswer, type ChatMode } from '../../shared/chat'
import { validateImages, type ChatImage } from '../../shared/chatImages'
import { validateModel } from '../../shared/models'
import { ctx } from '../app/state'
import { configDirFor } from '../claude/accounts'
import { cleanEnv } from '../pty/PtyManager'
import { resolveTool } from '../tools/resolve'
import { shellEnv } from '../tools/shellEnv'
import { knownWorktree } from './guards'
import { handle } from './handle'

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

function validAnswer(a: ChatAnswer): ChatAnswer {
  if (a?.behavior !== 'allow' && a?.behavior !== 'session' && a?.behavior !== 'deny') throw new Error('Invalid answer')
  if (a.answers === undefined) return { behavior: a.behavior }
  const entries = Object.entries(a.answers)
  if (entries.length > 4 || !entries.every(([k, v]) => text(k, 2000) && text(v, 4000))) throw new Error('Invalid answer')
  return { behavior: a.behavior, answers: Object.fromEntries(entries) }
}

export function registerChat(): void {
  handle('chat:start', async (projectId: string, path: string, model?: string) => {
    const { p, wt } = await knownWorktree(projectId, path)
    const one = validateModel(model)
    if (!one.ok) throw new Error(one.error)
    const fallback = validateModel(p.model)
    const configDir = configDirFor(ctx.store.get().settings, p)
    const binary = await resolveTool('claude')
    if (!binary) throw new Error('Claude Code (claude) was not found: check Settings > tools')
    const env = cleanEnv(await shellEnv())
    if (configDir) env.CLAUDE_CONFIG_DIR = configDir
    return ctx.chats.start({ projectId: p.id, cwd: wt.path, binary, env, model: one.value ?? (fallback.ok ? fallback.value : undefined) })
  })
  handle('chat:send', (id: string, prompt: string, images?: ChatImage[]) => {
    const attached = validateImages(images)
    if (!text(prompt, MAX_PROMPT_CHARS) || (!prompt.trim() && !attached.length)) throw new Error(`Write a message of at most ${MAX_PROMPT_CHARS} characters`)
    ctx.chats.send(id, prompt, attached)
  })
  handle('chat:commands', (id: string) => ctx.chats.menu(id))
  handle('chat:answer', (id: string, requestId: string, answer: ChatAnswer) => ctx.chats.answer(id, requestId, validAnswer(answer)))
  handle('chat:interrupt', (id: string) => ctx.chats.interrupt(id))
  handle('chat:setMode', (id: string, mode: ChatMode) => {
    if (!CHAT_MODES.includes(mode)) throw new Error('Invalid permission mode')
    return ctx.chats.setMode(id, mode)
  })
  handle('chat:close', (id: string) => ctx.chats.close(id))
}
