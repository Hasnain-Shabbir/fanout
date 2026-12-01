// Dev helper (not part of npm run e2e): screenshots of the recent UI changes against a throwaway repo, written to docs/screenshots/.
// Runs in the background like every e2e (no window is shown). Usage: node e2e/shot-features.mjs [outDir]
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { addProjectAndWorktree, closeApp, launch, makeSandbox, newWorktreeButton, sleep, waitTerm } from './harness.mjs'

const out = resolve(process.argv[2] ?? 'docs/screenshots')
mkdirSync(out, { recursive: true })
const sb = makeSandbox('shotfeatures')
const { app, page, pid } = await launch(sb)
const shot = async (name, opts = {}) => {
  await sleep(500)
  await page.screenshot({ path: join(out, `${name}.png`), ...opts })
  console.log('wrote', name)
}
// Through the Settings dialog, like a user: the open window picks the theme up from its own state.
const setTheme = async (id) => {
  await page.click('[data-testid="open-settings"]')
  await page.selectOption('[data-testid="set-appTheme"]', id)
  await page.click('[data-testid="settings-save"]')
  await page.waitForSelector('[data-testid="settings-saved"]')
  await page.click('[data-testid="settings-dialog"] button:has-text("Close")')
  await sleep(500)
}
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd })
const put = (wt, rel, text) => {
  mkdirSync(join(wt, rel, '..'), { recursive: true })
  writeFileSync(join(wt, rel), text)
}
let server
try {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1400, 860))
  const MAIN = 'feature-auth-oauth-providers'
  await addProjectAndWorktree(page, app, sb, MAIN)
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  for (const n of ['fix-billing-webhook-retries', 'chore-bump-deps']) {
    await newWorktreeButton(page, 0)
    await page.waitForSelector('[data-testid="branch-base"] .bsel-val:not(.ph)')
    await page.fill('input[placeholder="auth"]', n)
    await page.click('button:has-text("Create & open")')
    await page.waitForSelector(`.wt-row[data-wt="${n}"]`)
    await sleep(500)
  }
  const wt = join(sb.root, `repo-worktrees/${MAIN}`)

  // A realistic project: baseline commit, then a feature in progress (modified, new and deleted files in several folders).
  put(wt, 'package.json', '{ "name": "demo" }\n')
  put(wt, 'src/components/Button.tsx', 'export const Button = () => <button>ok</button>\n')
  put(wt, 'src/components/Card.tsx', 'export const Card = () => <div />\n')
  put(wt, 'src/lib/utils.ts', 'export const total = (price: number, qty: number): number => {\n  const tax = 0.2\n  return price * qty * (1 + tax)\n}\n')
  put(wt, 'server/routes/users.rb', 'class UsersController\n  def index\n    render json: User.all\n  end\nend\n')
  put(wt, 'docs/guide.md', '# Guide\n')
  put(wt, 'config/settings.yml', 'debug: false\n')
  g(wt, 'add', '.')
  g(wt, 'commit', '-q', '-m', 'baseline')
  put(wt, 'src/lib/utils.ts', 'export const total = (price: number, qty: number, discount = 0): number => {\n  const tax = 0.25\n  // apply the discount last\n  return price * qty * (1 + tax) - discount\n}\n')
  put(wt, 'src/components/Button.tsx', 'export const Button = ({ label }: { label: string }) => <button>{label}</button>\n')
  put(wt, 'src/features/billing/Invoice.tsx', 'export const Invoice = () => <section />\n')
  put(wt, 'src/features/billing/api.ts', 'export const fetchInvoices = async () => []\n')
  put(wt, 'server/routes/billing.rb', 'class BillingController\nend\n')
  put(wt, 'config/settings.yml', 'debug: true\n')
  execFileSync('rm', [join(wt, 'docs/guide.md')])

  // Claude session fixture for the context chip, and a real dev server inside the worktree.
  const dir = join(sb.sessions, wt.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, '66666666-6666-4666-8666-666666666666.jsonl'), [
    { type: 'user', cwd: wt, message: { role: 'user', content: 'add oauth providers' } },
    { type: 'assistant', cwd: wt, message: { role: 'assistant', model: 'claude-sonnet-5-5', usage: { input_tokens: 3, cache_read_input_tokens: 128400, cache_creation_input_tokens: 5200, output_tokens: 1800 }, content: [{ type: 'text', text: 'Done.' }] } }
  ].map((l) => JSON.stringify(l)).join('\n') + '\n')
  server = spawn(process.execPath, ['-e', "require('http').createServer((q,r)=>r.end('ok')).listen(5173,'127.0.0.1')"], { cwd: join(wt, 'src'), stdio: 'ignore' })
  await sleep(1000)

  await page.click(`.wt-row[data-wt="${MAIN}"]`)
  await sleep(6500) // one git poll: badges, server pill
  await page.click(`.wt-row[data-wt="chore-bump-deps"]`)
  await sleep(1500)
  await page.click(`.wt-row[data-wt="${MAIN}"]`)
  await sleep(1500)
  await shot('01-sidebar-and-context-chip')

  // Resizable sidebar: drag the edge wider so the long names show in full.
  const edge = await page.locator('.sb-resize').boundingBox()
  await page.mouse.move(edge.x + 3, 300)
  await page.mouse.down()
  await page.mouse.move(edge.x + 150, 300, { steps: 6 })
  await page.mouse.up()
  await shot('02-sidebar-resized')
  await page.dblclick('.sb-resize')

  // Tooltip that flips above the status bar instead of leaving the screen.
  await page.hover('[data-testid="ctx-chip"]')
  await sleep(500)
  await shot('03-tooltip-near-the-bottom-edge', { clip: { x: 200, y: 560, width: 1000, height: 300 } })
  await page.mouse.move(700, 300)

  // The /context breakdown behind the chip.
  await page.click('[data-testid="ctx-chip"]')
  await page.waitForSelector('[data-testid="context-total"]', { timeout: 20000 })
  await page.click('[data-testid="context-section"] summary >> nth=1')
  await shot('15-context-breakdown-list')
  await page.click('[data-testid="context-view-grid"]')
  await shot('16-context-breakdown-grid')
  await page.click('[data-testid="context-view-list"]')
  await page.click('[data-testid="context-dialog"] button:has-text("Close")')

  // Branch dropdown.
  await newWorktreeButton(page, 0)
  await page.waitForSelector('[data-testid="branch-base"] .bsel-val:not(.ph)')
  await page.click('[data-testid="branch-base"]')
  await shot('04-branch-dropdown')
  await page.keyboard.press('Escape')
  await page.click('.modal button:has-text("Cancel")')

  // Running servers.
  await page.click('[data-testid="open-servers"]')
  await page.waitForSelector('[data-testid="server-row"]', { timeout: 15000 })
  await shot('05-running-servers')
  await page.click('[data-testid="servers-dialog"] button:has-text("Close")')

  // Diff: VS Code colours, word highlights, syntax colours, file icons.
  await page.click('[data-testid="open-diff"]')
  await page.waitForSelector('[data-testid="diff-file-src/lib/utils.ts"]')
  await page.click('[data-testid="diff-file-src/lib/utils.ts"]')
  await page.waitForSelector('[data-testid="diff-lines"] .dl.add')
  await shot('06-diff-unified-vscode-colours')
  await page.click('[data-testid="diff-view-toggle"]')
  await shot('07-diff-split')
  await page.click('[data-testid="diff-view-toggle"]')

  // Show in tree from the diff.
  await page.click('[data-testid="diff-file-src/features/billing/Invoice.tsx"]')
  await page.click('[data-testid="diff-reveal"]')
  await page.waitForSelector('[data-testid="fv-file"][data-selected="true"]')
  await shot('08-files-tree-material-icons-and-reveal')
  await page.click('[data-testid="fv-changed-only"]')
  await shot('09-files-changed-only')
  await page.click('[data-testid="fv-changed-only"]')

  // Themes: the same diff in each.
  await page.click('.tab[data-kind="files"] .tab-x')
  for (const [id, n] of [['one-dark', '10'], ['monokai', '11'], ['solarized-dark', '12']]) {
    await setTheme(id)
    await page.click('.tab[data-kind="diff"]')
    await page.click('[data-testid="diff-file-src/lib/utils.ts"]')
    await shot(`${n}-theme-${id}`)
  }
  await setTheme('midnight')

  // Workspaces: save the current screen, then show the list.
  await page.click('[data-testid="open-workspaces"]')
  await page.fill('[data-testid="ws-name"]', 'Billing feature')
  await page.click('[data-testid="ws-save"]')
  await page.waitForSelector('[data-testid="ws-row"]')
  await page.fill('[data-testid="ws-name"]', 'Review before release')
  await page.click('[data-testid="ws-save"]')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="ws-row"]').length === 2)
  await shot('14-workspaces-dialog')
  await page.click('[data-testid="workspaces-dialog"] button:has-text("Close")')

  // Group form with a brand-new worktree.
  await page.click('[data-testid="open-groups"]')
  await page.waitForSelector('[data-testid="group-form"]')
  await page.fill('[data-testid="group-name-input"]', 'F02 Billing')
  await page.selectOption('[data-testid="group-wt-0"]', { label: `repo / ${MAIN}` })
  await page.selectOption('[data-testid="group-wt-1"]', { label: '＋ New worktree and branch…' })
  await page.waitForSelector('[data-testid="group-fresh-base-1"] .bsel-val:not(.ph)')
  await page.fill('[data-testid="group-fresh-branch-1"]', 'feature/billing-api')
  await shot('13-group-new-worktree')
} finally {
  try { server?.kill() } catch { /* gone */ }
  await closeApp(app, pid, 'shot-features')
  sb.cleanup()
}
