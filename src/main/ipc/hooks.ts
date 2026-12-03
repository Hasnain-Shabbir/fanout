import { app } from 'electron'
import { HOOK_EVENTS, SETTINGS_REL_PATH, digest, hookState, planInstall, planRemove } from '../../shared/hooksConfig'
import type { HooksApplyResult, HooksMode, HooksPreview, HooksPreviewItem } from '../../shared/types'
import { isPathIgnored, listWorktrees } from '../git/git'
import { hookScript } from '../hooks/events'
import { ensureHookScript, hookPaths, readSettingsFile, writeSettingsFile } from '../hooks/files'
import { knownWorktree, project, safeReal } from './guards'
import { handle } from './handle'

export function registerHooks(): void {
  // ---- Status hooks installer (opt-in). Writes only `<worktree>/.claude/settings.local.json`, only after the
  // user reviewed this exact diff (digest-checked), merging with what is there. Never `~/.claude`. ----
  const hooksMode = (m: unknown): HooksMode => {
    if (m !== 'install' && m !== 'remove') throw new Error('Bad hooks mode')
    return m
  }

  handle('hooks:preview', async (projectId: string, modeArg: HooksMode): Promise<HooksPreview> => {
    const mode = hooksMode(modeArg)
    const p = project(projectId)
    const hp = hookPaths(app.getPath('userData'))
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    const items: HooksPreviewItem[] = await Promise.all(
      wts.map(async (wt): Promise<HooksPreviewItem> => {
        const base = { path: wt.path, label: wt.branch ?? wt.path.split('/').pop() ?? wt.path, isMain: wt.isMain, settingsFile: `${wt.path}/${SETTINGS_REL_PATH}` }
        try {
          if (!safeReal(wt.path)) throw new Error('The folder does not exist')
          const text = readSettingsFile(wt.path)
          const plan = mode === 'install' ? planInstall(text, hp.script) : planRemove(text)
          const state = hookState(text)
          if (!plan.ok) return { ...base, state, changed: false, diff: '', summary: '', digest: digest(text), error: plan.error, gitIgnored: null }
          const gitIgnored = mode === 'install' && plan.changed && text === null ? await isPathIgnored(wt.path, SETTINGS_REL_PATH) : null
          return { ...base, state, changed: plan.changed, diff: plan.diff, summary: plan.summary, digest: digest(text), gitIgnored }
        } catch (e) {
          return { ...base, state: 'none', changed: false, diff: '', summary: '', digest: '', error: e instanceof Error ? e.message : String(e), gitIgnored: null }
        }
      })
    )
    return { mode, scriptPath: hp.script, scriptText: hookScript(hp.events), eventsPath: hp.events, events: [...HOOK_EVENTS], items }
  })

  handle('hooks:apply', async (projectId: string, modeArg: HooksMode, requested: { path: string; digest: string }[]): Promise<HooksApplyResult> => {
    const mode = hooksMode(modeArg)
    if (!Array.isArray(requested) || requested.length === 0 || requested.length > 64) throw new Error('Nothing selected')
    const hp = hookPaths(app.getPath('userData'))
    const res: HooksApplyResult = { written: [], unchanged: [], errors: [] }
    let scriptReady = false
    for (const it of requested) {
      try {
        const { wt } = await knownWorktree(projectId, String(it?.path)) // path must be in git's list for this project
        const text = readSettingsFile(wt.path)
        if (digest(text) !== it.digest) throw new Error('The settings file changed since you reviewed it. Open the dialog again to review the new diff.')
        const plan = mode === 'install' ? planInstall(text, hp.script) : planRemove(text)
        if (!plan.ok) throw new Error(plan.error)
        if (!plan.changed) {
          res.unchanged.push(wt.path)
          continue
        }
        if (mode === 'install' && !scriptReady) {
          ensureHookScript(hp) // the script lives in the app's own data dir
          scriptReady = true
        }
        writeSettingsFile(wt.path, plan.after)
        res.written.push(wt.path)
      } catch (e) {
        res.errors.push({ path: String(it?.path), error: e instanceof Error ? e.message : String(e) })
      }
    }
    return res
  })
}
