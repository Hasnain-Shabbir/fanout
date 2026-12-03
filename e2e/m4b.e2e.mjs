// M4b flows: status hooks (install with diff + confirm, hook events flip status, forged events ignored, remove),
// split view, and .code-workspace generation. Throwaway repos, temp data dir, fake claude/code only.
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { projectMenu, addProjectAndWorktree, addProjectWithWorktree, check, closeApp, failed, launch, makeExtraRepo, makeSandbox, ptyChildren, sleep, termText, typeInTerm, waitTerm } from './harness.mjs'

const status = (page) => page.locator('[data-testid="wt-status"]').first().textContent().catch(() => null)
async function waitStatus(page, label, timeout = 15000) {
  const end = Date.now() + timeout
  let s = null
  while (Date.now() < end) {
    s = await status(page)
    if (s === label) return true
    await sleep(150)
  }
  throw new Error(`status never became "${label}" (last: ${s})`)
}
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const ipc = (page, fn, ...args) => page.evaluate(async ([f, a]) => { try { return { ok: true, v: await window.api[f](...a) } } catch (e) { return { ok: false, error: String(e?.message ?? e) } } }, [fn, args])

// ---------------------------------------------------------------- hooks
{
  const sb = makeSandbox('hk')
  const { app, page, pid } = await launch(sb)
  try {
    await addProjectAndWorktree(page, app, sb, 'hk')
    await waitTerm(page, /FAKE-CLAUDE-READY/)
    const wtPath = await page.locator('.statusbar .path').first().textContent()
    const settingsFile = join(wtPath, '.claude/settings.local.json')
    const mainSettings = join(sb.repo, '.claude/settings.local.json')
    const seed = { permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] }, model: 'x' }
    mkdirSync(join(wtPath, '.claude'), { recursive: true })
    writeFileSync(settingsFile, JSON.stringify(seed, null, 2) + '\n')
    await waitStatus(page, 'idle', 20000)
    check('before install: heuristics give idle', true)

    await projectMenu(page, 'project-hooks')
    await page.waitForSelector('[data-testid="hooks-dialog"]')
    await page.waitForSelector('[data-testid="hooks-item"]')
    const items = await page.locator('[data-testid="hooks-item"]').count()
    check('install dialog lists main checkout and the worktree', items === 2, `items=${items}`)
    const diffText = (await page.locator('[data-testid="hooks-diff"]').allTextContents()).join('\n')
    check('diff shows added hook lines and the script path', /\+ .*wt-claude-hook\.sh/.test(diffText) && /PermissionRequest/.test(diffText), diffText.slice(0, 300))
    check('diff keeps existing user hook as context (not removed)', /echo mine/.test(diffText) && !/- .*echo mine/.test(diffText))
    check('nothing written before confirm', !existsSync(mainSettings) && JSON.stringify(readJson(settingsFile)) === JSON.stringify(seed))
    check('hook script not created before confirm', !existsSync(join(sb.data, 'hooks/wt-claude-hook.sh')))
    await page.click('[data-testid="hooks-confirm"]')
    await page.waitForSelector('[data-testid="hooks-result"]')
    const merged = readJson(settingsFile)
    check('merged file keeps permissions, model and the existing Stop hook', merged.model === 'x' && merged.permissions.allow[0] === 'Bash(ls)' && JSON.stringify(merged.hooks.Stop).includes('echo mine'))
    check('merged file has our hooks for the events', ['PermissionRequest', 'UserPromptSubmit', 'Stop', 'Notification'].every((e) => JSON.stringify(merged.hooks[e] ?? '').includes('wt-claude-hook.sh')))
    check('main checkout got its own file', existsSync(mainSettings))
    const script = join(sb.data, 'hooks/wt-claude-hook.sh')
    check('hook script written under the data dir and executable', existsSync(script) && (statSync(script).mode & 0o100) !== 0)
    check('nothing written to the real ~/.claude (sandbox data dir only)', !JSON.stringify(merged).includes('.claude/settings.json'))
    await page.click('[data-testid="hooks-dialog"] button:has-text("Close")')

    // A hook event flips the status (output alone would say "working").
    await typeInTerm(page, 'hook:PermissionRequest\n')
    await waitStatus(page, 'needs input')
    check('PermissionRequest hook -> needs input', true)
    check('tab shows the hooked marker', (await page.locator('[data-testid="hooked"]').count()) >= 1)
    await typeInTerm(page, 'hook:UserPromptSubmit\n')
    await waitStatus(page, 'working')
    check('UserPromptSubmit hook -> working', true)
    await waitStatus(page, 'idle', 12000) // by design: working lasts only while output is recent (Stop is not sent on interrupt)
    check('working falls back to heuristics (idle) once output goes quiet', true)
    await typeInTerm(page, 'hook:Stop\n')
    await waitStatus(page, 'idle')
    check('Stop hook -> idle', true)
    await typeInTerm(page, 'bell\n')
    await sleep(1500)
    check('hook precedence: a bell after Stop does not override the hook state', (await status(page)) === 'idle', String(await status(page)))

    // The stream carries no prompt/transcript text.
    const log = readFileSync(join(sb.data, 'hooks/events.log'), 'utf8')
    check('events.log has events and no prompt/transcript/message text', /wtc1\t\d+\tStop\t/.test(log) && !/SECRET/.test(log), log.slice(0, 300))

    // Forged / garbage events are ignored.
    const ptyId = await page.locator('.term[data-visible="true"]').getAttribute('data-pty')
    const ev = (event, pty, wt, nt = '-') => `wtc1\t${Math.floor(Date.now() / 1000)}\t${event}\t${pty}\tsess\t${nt}\t${wt}\n`
    appendFileSync(join(sb.data, 'hooks/events.log'), 'garbage line\n' + ev('PermissionRequest', '00000000-0000-4000-8000-000000000000', wtPath) + ev('PermissionRequest', ptyId, '/tmp/elsewhere') + ev('PermissionRequest', ptyId, sb.repo) + ev('Bogus', ptyId, wtPath) + '\x00\x01binary\n')
    await sleep(1500)
    check('unknown pty, wrong worktree, other worktree path, unknown event and garbage are ignored', (await status(page)) === 'idle', String(await status(page)))
    appendFileSync(join(sb.data, 'hooks/events.log'), ev('Notification', ptyId, wtPath, 'permission_prompt'))
    await waitStatus(page, 'needs input')
    check('a well-formed event for this terminal is accepted', true)
    await typeInTerm(page, 'hook:Stop\n')
    await waitStatus(page, 'idle')

    // Remove only ours.
    await projectMenu(page, 'project-hooks')
    await page.click('[data-testid="hooks-mode-remove"]')
    await page.waitForSelector('[data-testid="hooks-diff"]')
    const rdiff = (await page.locator('[data-testid="hooks-diff"]').allTextContents()).join('\n')
    check('remove diff shows removed lines for our script only', /- .*wt-claude-hook\.sh/.test(rdiff) && !/- .*echo mine/.test(rdiff), rdiff.slice(0, 300))
    await page.click('[data-testid="hooks-confirm"]')
    await page.waitForSelector('[data-testid="hooks-result"]')
    check('remove restores the original user file exactly', JSON.stringify(readJson(settingsFile)) === JSON.stringify(seed), readFileSync(settingsFile, 'utf8'))
    check('remove leaves the main checkout file without our entries', !readFileSync(mainSettings, 'utf8').includes('wt-claude-hook.sh'))
    await page.click('[data-testid="hooks-dialog"] button:has-text("Close")')
    await typeInTerm(page, 'hook:Stop\n')
    await waitTerm(page, /hook-ran:Stop:1/) // only the user's own Stop hook remains
    check('after remove the fake claude runs only the user hook', true)

    // IPC: hooks:apply refuses paths that are not worktrees of the project.
    const projectId = (await ipc(page, 'getConfig')).v.config.projects[0].id
    const bad = await ipc(page, 'hooksApply', projectId, 'install', [{ path: '/tmp', digest: 'x' }])
    check('hooks:apply rejects a path outside the worktree list', bad.ok && bad.v.errors.length === 1 && bad.v.written.length === 0, JSON.stringify(bad))
    check('/tmp not touched', !existsSync('/tmp/.claude/settings.local.json'))
  } catch (e) {
    check('hooks flow ran without exception', false, String(e?.stack ?? e))
  } finally {
    await closeApp(app, pid, 'm4b-hooks')
    sb.cleanup()
  }
}

// ---------------------------------------------------------------- hooks: invalid settings are refused, not rewritten
{
  const sb = makeSandbox('hk2')
  const { app, page, pid } = await launch(sb)
  try {
    await addProjectAndWorktree(page, app, sb, 'bad')
    await waitTerm(page, /FAKE-CLAUDE-READY/)
    mkdirSync(join(sb.repo, '.claude'), { recursive: true })
    writeFileSync(join(sb.repo, '.claude/settings.local.json'), '{ not json')
    await projectMenu(page, 'project-hooks')
    await page.waitForSelector('[data-testid="hooks-item"]')
    const err = await page.locator('[data-testid="hooks-item"] pre.err').count()
    check('invalid JSON settings file is reported and not selectable', err === 1)
    await page.click('[data-testid="hooks-confirm"]', { timeout: 1500, trial: true }).then(() => null, () => null)
    await page.click('[data-testid="hooks-confirm"]').catch(() => {})
    await sleep(500)
    check('invalid file untouched', readFileSync(join(sb.repo, '.claude/settings.local.json'), 'utf8') === '{ not json')
  } catch (e) {
    check('hooks invalid flow ran without exception', false, String(e?.stack ?? e))
  } finally {
    await closeApp(app, pid, 'm4b-hooks2')
    sb.cleanup()
  }
}

// ---------------------------------------------------------------- split view + workspace
{
  const sb = makeSandbox('sp')
  const backend = makeExtraRepo(sb, 'backend')
  const { app, page, pid } = await launch(sb)
  try {
    await addProjectAndWorktree(page, app, sb, 'sa')
    await waitTerm(page, /FAKE-CLAUDE-READY/)
    await addProjectWithWorktree(page, app, backend, 1, 'sb')
    await waitTerm(page, /FAKE-CLAUDE-READY/)
    await page.click('.wt-row[data-wt="sa"]')
    await sleep(500)
    const sizeOf = async () => {
      const count = async () => [...(await termText(page)).matchAll(/SIZE (\d+) (\d+)/g)]
      const n0 = (await count()).length
      await typeInTerm(page, 'size\n')
      for (let i = 0; i < 50; i++) {
        const all = await count()
        if (all.length > n0) return Number(all[all.length - 1][2])
        await sleep(150)
      }
      throw new Error('no SIZE output')
    }
    const fullCols = await sizeOf()
    const heads = () => page.locator('[data-testid="pane-head"]').count()
    const visTerms = () => page.locator('.term[data-visible="true"]').count()
    check('single pane: one tab strip, no dividers, one visible terminal', (await heads()) === 1 && (await page.locator('[data-testid="divider"]').count()) === 0 && (await visTerms()) === 1)
    const pidsBefore = ptyChildren(pid).map((p) => p.pid).sort()

    // Tile a second worktree beside the current one (worktree-row action): moves its existing terminal, starts nothing.
    await page.hover('.wt-row[data-wt="sb"]')
    await page.click('.wt-row[data-wt="sb"] [data-testid="wt-more"]')
    await page.click('[data-testid="wt-split"]')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
    check('split shows two tab strips, a divider and two visible terminals', (await heads()) === 2 && (await visTerms()) === 2 && (await page.locator('[data-testid="divider"]').count()) === 1)
    const widths = async () => page.locator('.term[data-visible="true"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)))
    const w0 = await widths()
    check('each tile is about half the width', w0.every((w) => w > 200) && Math.abs(w0[0] - w0[1]) < 40, JSON.stringify(w0))
    check('exactly one pane is focused/current', (await page.locator('[data-testid="pane-head"][data-current="true"]').count()) === 1)
    await sleep(500)
    const halfCols = await sizeOf()
    check('pty resized for the narrower pane (fit + pty resize)', halfCols < fullCols * 0.7 && halfCols > 20, `full=${fullCols} half=${halfCols}`)

    // Focus the other tile by clicking it; typing goes there only.
    const other = page.locator('.term[data-visible="true"][data-focused="false"]')
    const otherPty = await other.getAttribute('data-pty')
    await other.click()
    await page.waitForSelector(`.term[data-pty="${otherPty}"][data-focused="true"]`)
    check('clicking a tile makes it the focused one', true)
    await page.keyboard.type('hello-there\n')
    await sleep(500)
    const focusedText = await page.locator(`.term[data-pty="${otherPty}"] .xterm-rows`).innerText()
    const rest = await page.locator(`.term[data-visible="true"]:not([data-pty="${otherPty}"]) .xterm-rows`).innerText()
    check('input reaches the focused tile only', /echo: hello-there/.test(focusedText) && !/hello-there/.test(rest))

    // Drag the divider: both tiles resize and the ptys follow.
    const box = await page.locator('[data-testid="divider"]').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    const w1 = await widths()
    check('dragging the divider resizes the tiles', Math.abs(w1[0] - w0[0]) > 100 && Math.abs(w1[0] + w1[1] - (w0[0] + w0[1])) < 8, `${w0} -> ${w1}`)
    await page.waitForSelector('.termarea:not(.resizing)')

    // 3 and 4 tiles: split buttons start a fresh Claude of the same worktree in the new tile.
    // A narrow pane keeps its split buttons in the ⋯ menu, so use whichever the first pane shows.
    const split = async (name) => {
      const direct = page.locator(`[data-testid="split-${name}"]`).first()
      if (await direct.count()) return direct.click()
      await page.locator('[data-testid="pane-more"]').first().click()
      await page.click(`[data-testid="pm-split-${name}"]`)
    }
    await split('right')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 3)
    await split('down')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 4)
    await page.waitForFunction(() => document.querySelectorAll('.term[data-visible="true"]').length === 4)
    check('four tiles, four visible terminals', (await visTerms()) === 4 && (await page.locator('[data-testid="divider"]').count()) === 3)
    await page.click('[data-testid="tile-grid"]')
    await sleep(300)
    const rects = await page.locator('.term[data-visible="true"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }))
    check('tile grid makes an even 2x2', rects.every(([w, h]) => Math.abs(w - rects[0][0]) < 6 && Math.abs(h - rects[0][1]) < 6), JSON.stringify(rects))
    const pids4 = ptyChildren(pid).map((p) => p.pid).sort()

    // Closing panes kills nothing: tabs merge into the neighbour.
    while ((await heads()) > 1) await page.locator('[data-testid="pane-close"]').first().click()
    await sleep(500)
    check('closing panes restarts/kills nothing (same pty processes)', JSON.stringify(ptyChildren(pid).map((p) => p.pid).sort()) === JSON.stringify(pids4))
    check('all tabs merged into the remaining pane (scrollable strip)', (await page.locator('.tab').count()) === 4 && (await visTerms()) === 1)
    await sleep(500)
    const backCols = await sizeOf()
    check('width restored after closing the panes', Math.abs(backCols - fullCols) <= 2, `full=${fullCols} back=${backCols}`)

    // Shortcut: Cmd+\ splits right (new Claude), again closes the focused pane.
    await page.keyboard.press('Meta+Backslash')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
    check('Cmd+\\ splits right', true)
    await page.keyboard.press('Meta+Backslash')
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 1)
    check('Cmd+\\ again closes the focused pane', true)
    // The extra Claude from Cmd+\\ spawns asynchronously: wait for the count to settle instead of sampling once.
    for (let i = 0; i < 30 && ptyChildren(pid).length !== pids4.length + 1; i++) await sleep(100)
    const settled = ptyChildren(pid) // one sample: the check and its message must describe the same thing
    check('no unexpected processes left (only the extra Claude sessions we started)', settled.length === pids4.length + 1, `${settled.length} vs ${pids4.length}: ${JSON.stringify(settled.map((p) => p.cmd.slice(0, 60)))}`)

    // ---- new sessions stay in the project you are looking at
    await page.click('.wt-row[data-wt="sa"]')
    await sleep(300)
    const before = await page.locator('.tab').count()
    await page.locator('[data-testid="new-claude"]').first().click()
    await page.waitForFunction((n) => document.querySelectorAll('.tab').length > n, before)
    const crumb = await page.locator('[data-testid="crumb"]').textContent()
    check('"+ claude" while viewing project 1 opens in project 1 (not project 2)', /repo/.test(crumb) && /sa/.test(crumb) && !/backend/.test(crumb), crumb)

    // ---- open the whole project in VS Code (one workspace with every worktree)
    await projectMenu(page, 'project-open-vscode', 0)
    const allWs = join(sb.data, 'workspaces/repo-all-worktrees.code-workspace')
    for (let i = 0; i < 30 && !(existsSync(sb.codeLog) && readFileSync(sb.codeLog, 'utf8').includes(allWs)); i++) await sleep(200)
    check('project menu opens the generated all-worktrees workspace in the editor', existsSync(allWs) && readFileSync(sb.codeLog, 'utf8').includes(allWs))
    const allJson = readJson(allWs)
    const listed = (await ipc(page, 'listWorktrees', (await ipc(page, 'getConfig')).v.config.projects[0].id)).v
    check('workspace lists every worktree of the project', allJson.folders.length === listed.length && listed.every((w) => allJson.folders.some((f) => f.path === w.path)), JSON.stringify(allJson))

    // ---- workspace
    await page.click('[data-testid="open-workspace"]')
    await page.waitForSelector('[data-testid="workspace-dialog"]')
    await page.locator('[data-testid="ws-wt"][data-wt="repo / sa"] input').check()
    check('write disabled until two worktrees are chosen', await page.locator('[data-testid="ws-write"]').isDisabled())
    await page.locator('[data-testid="ws-wt"][data-wt="backend / sb"] input').check()
    await page.fill('[data-testid="ws-name"]', 'auth-feature')
    await page.waitForSelector('[data-testid="ws-target"]')
    const target = join(sb.data, 'workspaces/auth-feature.code-workspace')
    check('target path shown before writing, under the app folder', (await page.locator('[data-testid="ws-target"]').textContent()) === target)
    check('nothing written yet', !existsSync(target))
    await page.click('[data-testid="ws-write-open"]')
    await page.waitForSelector('[data-testid="ws-written"]')
    const ws = readJson(target)
    check('workspace file has both worktrees', ws.folders.length === 2 && ws.folders.every((f) => existsSync(f.path)), JSON.stringify(ws))
    await sleep(800)
    check('opened via the (fake) editor with the workspace path', existsSync(sb.codeLog) && readFileSync(sb.codeLog, 'utf8').includes(target))
    check('no workspace file inside the repos', !readdirSync(sb.repo).some((f) => f.endsWith('.code-workspace')) && !readdirSync(backend).some((f) => f.endsWith('.code-workspace')))
    await page.fill('[data-testid="ws-name"]', 'auth-feature ')
    await page.fill('[data-testid="ws-name"]', 'auth-feature')
    await page.waitForSelector('[data-testid="ws-overwrite"]')
    check('existing file: no silent overwrite (write disabled until confirmed)', await page.locator('[data-testid="ws-write"]').isDisabled())
    await page.locator('[data-testid="ws-overwrite"]').check()
    check('overwrite enabled after explicit confirm', await page.locator('[data-testid="ws-write"]').isEnabled())
    // user-chosen folder
    const chosen = join(sb.root, 'chosen')
    mkdirSync(chosen)
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, chosen)
    await page.click('[data-testid="ws-choose"]')
    await page.waitForFunction((t) => document.querySelector('[data-testid="ws-target"]')?.textContent === t, join(chosen, 'auth-feature.code-workspace'))
    await page.click('[data-testid="ws-write"]')
    await page.waitForSelector('[data-testid="ws-written"]')
    check('written into the folder the user chose', existsSync(join(chosen, 'auth-feature.code-workspace')))

    // IPC hardening
    const cfg = (await ipc(page, 'getConfig')).v.config
    const p0 = cfg.projects[0]
    const wt0 = (await ipc(page, 'listWorktrees', p0.id)).v?.[0]
    const sel = [{ projectId: p0.id, path: wt0?.path }, { projectId: p0.id, path: '/tmp' }]
    check('workspace:preview rejects a path that is not a known worktree', !(await ipc(page, 'workspacePreview', { selection: sel, name: 'x' })).ok)
    check('workspace:write rejects a traversal name', !(await ipc(page, 'workspaceWrite', { selection: [{ projectId: p0.id, path: wt0?.path }, { projectId: p0.id, path: wt0?.path }], name: '../evil' }, false)).ok)
    const two = (await ipc(page, 'workspacePreview', { selection: [{ projectId: p0.id, path: wt0?.path }, { projectId: cfg.projects[1].id, path: (await ipc(page, 'listWorktrees', cfg.projects[1].id)).v[0].path }], name: 'ok', dir: '/tmp' }))
    check('workspace:preview rejects a folder that was not chosen with the dialog', !two.ok && /Choose folder/.test(two.error ?? ''), JSON.stringify(two))
  } catch (e) {
    check('split/workspace flow ran without exception', false, String(e?.stack ?? e))
  } finally {
    await closeApp(app, pid, 'm4b-split')
    sb.cleanup()
  }
}

console.log(failed() ? `\n${failed()} check(s) FAILED` : '\nm4b: all checks passed')
process.exit(failed() ? 1 : 0)
