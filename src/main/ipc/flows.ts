import { createHash } from 'node:crypto'
import { accountName } from '../../shared/spaces'
import { MAX_SAVED_FLOWS, flowPrompt, parseFlowAnswer, sanitizeFlows, sendsDiff, viewFlows, type FlowView, type PromptFile, type SavedFlows } from '../../shared/flows'
import type { DiffMode, ReviewSummary } from '../../shared/types'
import { ctx } from '../app/state'
import { configDirFor } from '../claude/accounts'
import { askForFlows } from '../claude/flowCall'
import { fileDiff } from '../git/git'
import { resolveTool } from '../tools/resolve'
import { handle } from './handle'
import { reviewSummary } from './review'

const keyOf = (s: ReviewSummary) => createHash('sha1').update(s.files.map((f) => `${f.path}\0${f.sig}`).sort().join('\n')).digest('hex')
const view = (saved: SavedFlows, s: ReviewSummary) => viewFlows(saved, s.files.map((f) => f.path), keyOf(s))
/** One run per worktree and mode: a second click waits for the first instead of paying twice. */
const running = new Map<string, Promise<FlowView>>()

async function build(projectId: string, path: string, mode: DiffMode): Promise<FlowView> {
  const { p, wtPath, summary } = await reviewSummary(projectId, path, mode)
  if (!summary.files.length) throw new Error('There are no changes to group')
  const bin = await resolveTool('claude')
  if (!bin) throw new Error('Claude Code (claude) was not found: check Settings > tools')
  const config = ctx.store.get()
  const account = accountName(config.spaces, p) ?? ''
  const limit = (await ctx.limits.refresh(account))[account]
  if (config.settings.stopAtLimit && limit?.blocked && !limit.continued) throw new Error('This account has used up its plan limit. Grouping would spend extra usage.')

  const files: PromptFile[] = []
  for (const f of summary.files) {
    // A link or a folder has no content signature (a deleted file has none either, but its diff is wanted).
    const readable = (f.status === 'D' || !f.sig.endsWith(':')) && sendsDiff(f.path) && (!f.oldPath || sendsDiff(f.oldPath))
    const diff = readable ? await fileDiff(wtPath, p.repoPath, mode, f) : null
    files.push({ path: f.path, status: f.status, patch: diff && !diff.binary ? diff.patch : null })
  }
  const answer = parseFlowAnswer(await askForFlows(bin, flowPrompt(files), configDirFor(config, p)))
  const changed = new Set(summary.files.map((f) => f.path))
  const saved: SavedFlows = { key: keyOf(summary), tokens: answer.tokens, flows: sanitizeFlows(answer.flows, (x) => changed.has(x)) }
  ctx.store.update((c) => {
    const { [`${wtPath}\n${mode}`]: _, ...rest } = c.flows ?? {}
    c.flows = Object.fromEntries([...Object.entries(rest).slice(-(MAX_SAVED_FLOWS - 1)), [`${wtPath}\n${mode}`, saved]])
  })
  return view(saved, summary)
}

export function registerFlows(): void {
  handle('flows:get', async (projectId: string, path: string, mode: DiffMode): Promise<FlowView | null> => {
    const { wtPath, summary } = await reviewSummary(projectId, path, mode)
    const saved = ctx.store.get().flows?.[`${wtPath}\n${summary.mode}`]
    return saved ? view(saved, summary) : null
  })
  handle('flows:build', (projectId: string, path: string, mode: DiffMode): Promise<FlowView> => {
    const key = `${projectId}\n${path}\n${mode}`
    let run = running.get(key)
    if (!run) running.set(key, (run = build(projectId, path, mode).finally(() => running.delete(key))))
    return run
  })
}
