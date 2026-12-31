import type { SDKUserMessage, query } from '@anthropic-ai/claude-agent-sdk'
import type { QueryFn } from '../chat/ChatManager'

const TIMEOUT_MS = 30_000

/**
 * What `/usage` shows, asked over the SDK. No prompt is ever sent, so no model runs and no tokens are used.
 * No settings, MCP servers or session file: nothing of the user's is loaded or written.
 */
export async function readUsage(run: QueryFn, binary: string, env: Record<string, string>, cwd: string): Promise<unknown> {
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  // eslint-disable-next-line require-yield
  async function* nothing(): AsyncGenerator<SDKUserMessage> {
    await held
  }
  const q: ReturnType<typeof query> = run({ prompt: nothing(), options: { cwd, env, pathToClaudeCodeExecutable: binary, settingSources: [], strictMcpConfig: true, persistSession: false } })
  void (async () => {
    for await (const _ of q);
  })().catch(() => {})
  let timer: NodeJS.Timeout | undefined
  try {
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('The usage check timed out')), TIMEOUT_MS)))
    return await Promise.race([q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }), late])
  } finally {
    clearTimeout(timer)
    release()
    q.close()
  }
}
