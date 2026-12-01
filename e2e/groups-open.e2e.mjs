// Open a group: one Claude per member, each started with ONLY the group folder + a role pointer; handoff prompts are typed
// into the other session's input without being sent; safety checks.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addProjectAndWorktree, check, closeApp, failed, launch, makeSandbox, newWorktreeButton, ptyChildren, sleep, termText, waitTerm } from './harness.mjs'

const sb = makeSandbox('groupsopen')
const { app, page, pid } = await launch(sb)
const squash = (s) => s.replace(/\s+/g, '')
try {
  await addProjectAndWorktree(page, app, sb, 'fe-wt')
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'be-wt')
  await page.click('button:has-text("Create & open")')
  await page.waitForSelector('.wt-row[data-wt="be-wt"]')
  await sleep(500)
  // Close the auto-opened sessions so only group sessions are running.
  while ((await page.locator('.tab .tab-x').count()) > 0) await page.locator('.tab .tab-x').first().click({ force: true })
  await sleep(500)

  // Create the group the way a user does: through the dialog.
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  await page.fill('[data-testid="group-name-input"]', 'F01 Auth')
  await page.selectOption('[data-testid="group-wt-0"]', { label: 'repo / fe-wt' })
  await page.selectOption('[data-testid="group-wt-1"]', { label: 'repo / be-wt' })
  await page.click('[data-testid="group-create"]')
  await page.waitForSelector('[data-testid="group-detail"]')
  await page.click('[data-testid="groups-dialog"] >> text=Close')
  const group = JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8')).groups[0]
  const dir = join(sb.data, 'groups/f01-auth')

  // 1. Open the group.
  await page.click('[data-testid="open-groups"]')
  await page.click('[data-testid="group-open"]')
  await page.waitForFunction(() => document.querySelectorAll('.tab.claude').length === 2)
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="pane-head"]').length === 2)
  check('two panes, one tab each, titled by role', JSON.stringify((await page.locator('.tab .tab-title').allTextContents()).sort()) === JSON.stringify(['Backend', 'Frontend']))
  await sleep(1500)
  const procs = ptyChildren(pid).map((p) => p.cmd)
  const fe = procs.find((c) => c.includes('Frontend side'))
  const be = procs.find((c) => c.includes('Backend side'))
  check('each session was started with a role pointer for its own side', !!fe && !!be, JSON.stringify(procs.map((c) => c.slice(0, 120))))
  check('each session got --add-dir for the group folder, exactly once', [fe, be].every((c) => c && c.split('--add-dir').length === 2 && c.includes(`--add-dir ${dir}`)))
  check('the pointer tells the session to read GROUP.md and the scope index first', [fe, be].every((c) => c && c.includes(`${dir}/GROUP.md`) && c.includes('SCOPE-INDEX.md')))
  check('no other folder was added (not the other repo, not the scope reference)', [fe, be].every((c) => (c.match(/--add-dir/g) ?? []).length === 1 && !/--add-dir \S*repo-worktrees/.test(c)))

  // 2. Opening again shows the same sessions instead of starting new ones.
  await page.click('[data-testid="open-groups"]')
  await page.click('[data-testid="group-open"]')
  await sleep(1200)
  check('opening the group again does not start duplicate sessions', (await page.locator('.tab.claude').count()) === 2 && ptyChildren(pid).length === 2, `${ptyChildren(pid).length}`)

  // 2b. Sidebar status line.
  const card = '[data-testid="sb-group-F01 Auth"]'
  const line = '[data-testid="sb-group-line-F01 Auth"]'
  await page.waitForSelector(card)
  const h0 = (await page.locator(card).boundingBox()).height
  await page.waitForFunction((sel) => /Frontend idle · Backend idle/.test(document.querySelector(sel)?.textContent ?? ''), line, { timeout: 20000 })
  check('the sidebar shows the group with one status per role', true)
  check('the group dot is the overall status (idle)', (await page.getAttribute(card, 'data-status')) === 'idle')
  const who = /Frontend/.test(await page.textContent('[data-testid="group-menu"]')) ? 'Frontend' : 'Backend'
  await page.locator('.term[data-focused="true"] textarea').focus()
  await page.keyboard.type('bell\n')
  await page.waitForFunction(([sel, role]) => new RegExp(`${role} needs input`).test(document.querySelector(sel)?.textContent ?? ''), [line, who], { timeout: 20000 })
  check('a session that needs you turns the whole group to needs-input and names the role', (await page.getAttribute(card, 'data-status')) === 'needs-input' && !new RegExp(`${who === 'Frontend' ? 'Backend' : 'Frontend'} needs input`).test(await page.textContent(line)), await page.textContent(line))
  await page.keyboard.type('x') // your next keystroke clears it
  await page.waitForFunction((sel) => !/needs input/.test(document.querySelector(sel)?.textContent ?? ''), line, { timeout: 20000 })
  check('answering clears it again', true)
  await page.hover(card)
  check('the row keeps a fixed height through status changes and hover', Math.abs((await page.locator(card).boundingBox()).height - h0) < 0.5)
  await page.mouse.move(700, 400)

  // 3. The group menu and a handoff prompt.
  await page.waitForSelector('[data-testid="group-menu"]')
  const label = await page.textContent('[data-testid="group-menu"]')
  const me = /Frontend/.test(label) ? 'Frontend' : 'Backend'
  const other = me === 'Frontend' ? 'Backend' : 'Frontend'
  check('the topbar shows the group and my role', /F01 Auth/.test(label), label)
  await page.click('[data-testid="group-menu"]')
  await page.click(`[data-testid="gp-tell-${other}"]`)
  await page.waitForSelector('[data-testid="group-prompt"]')
  const ptext = await page.inputValue('[data-testid="group-prompt-text"]')
  check('the prompt is one line, addressed to the other side, and points at files', !/[\r\n]/.test(ptext) && ptext.includes(`You are the ${other} side`) && ptext.includes(`${dir}/GROUP.md`), ptext)
  await page.click('[data-testid="group-prompt-insert"]')
  await page.waitForSelector('[data-testid="group-prompt"]', { state: 'detached' })
  await sleep(600)
  const t1 = squash(await termText(page))
  check('the text is typed into the OTHER session’s input', t1.includes(squash(ptext.slice(0, 60))), t1.slice(-200))
  check('nothing was sent: the session did not receive a line', !/echo:Read/.test(t1))
  await page.keyboard.press('Enter')
  await waitTerm(page, /echo: Read /)
  check('pressing Enter yourself is what sends it', true)

  // 4. Record actions target my own session; a closed target is explained.
  await page.click('[data-testid="group-menu"]')
  await page.click('[data-testid="gp-decision"]')
  await page.waitForSelector('[data-testid="group-prompt"]')
  check('"record a decision" targets this session and names the decisions folder', (await page.inputValue('[data-testid="group-prompt-text"]')).includes(`${dir}/decisions/`))
  await page.click('[data-testid="group-prompt"] button:has-text("Cancel")')
  await page.locator(`.tab:has-text("${other}") .tab-x`).click()
  await sleep(400)
  await page.click('[data-testid="group-menu"]')
  await page.click(`[data-testid="gp-handoff-${other}"]`)
  await page.waitForSelector('[data-testid="group-prompt-closed"]')
  check('the sidebar shows the closed session as not running', new RegExp(`${other} not running`).test(await page.textContent(line)), await page.textContent(line))
  check('a handoff to a session that is not open says so and cannot be inserted', await page.isDisabled('[data-testid="group-prompt-insert"]'))
  await page.click('[data-testid="group-prompt"] button:has-text("Cancel")')

  // 5. Safety over IPC.
  const errs = await page.evaluate(async (g) => {
    const { config } = await window.api.getConfig()
    const p = config.projects[0]
    const wts = await window.api.listWorktrees(p.id)
    const main = wts.find((w) => w.isMain)
    const fe = g.members[0]
    const tries = {
      notMember: () => window.api.pty.create({ projectId: p.id, worktreePath: main.path, kind: 'claude', cols: 80, rows: 24, groupId: g.id }),
      shell: () => window.api.pty.create({ projectId: p.id, worktreePath: fe.worktreePath, kind: 'shell', cols: 80, rows: 24, groupId: g.id }),
      unknownGroup: () => window.api.pty.create({ projectId: p.id, worktreePath: fe.worktreePath, kind: 'claude', cols: 80, rows: 24, groupId: 'nope' }),
      badAction: () => window.api.groupPrompt(g.id, 'rm -rf', fe.worktreePath),
      toSelf: () => window.api.groupPrompt(g.id, 'tell', fe.worktreePath, fe.worktreePath),
      fromOutsider: () => window.api.groupPrompt(g.id, 'brief', main.path)
    }
    const r = {}
    for (const [k, f] of Object.entries(tries)) {
      try { await f(); r[k] = 'allowed' } catch (e) { r[k] = String(e.message ?? e) }
    }
    return r
  }, group)
  check('a worktree that is not a member cannot join a group', /not a member/.test(errs.notMember), errs.notMember)
  check('only Claude sessions can join a group', /Only Claude/.test(errs.shell), errs.shell)
  check('an unknown group id is refused', /not a member/.test(errs.unknownGroup), errs.unknownGroup)
  check('an unknown prompt action is refused', /Unknown action/.test(errs.badAction), errs.badAction)
  check('a handoff to yourself is refused', /another member/.test(errs.toSelf), errs.toSelf)
  check('a prompt from a worktree outside the group is refused', /not a member/.test(errs.fromOutsider), errs.fromOutsider)
} catch (e) {
  check('groups-open flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'groupsopen')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
