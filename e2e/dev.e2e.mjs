// Optional: drives `npm run dev` (Vite dev server + HMR build) over CDP. Not part of `npm run e2e`.

import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { ROOT, newWorktreeButton, makeSandbox, sleep, waitTerm, check, failed } from './harness.mjs'
const sb = makeSandbox('dev')
const env = { ...process.env, SHELL: '/bin/zsh', ZDOTDIR: sb.zdot, WT_CLAUDE_DATA_DIR: sb.data, WT_CLAUDE_SESSIONS_DIR: sb.sessions }
// The native folder picker can't be driven here, so the project is seeded in the config before launch.
writeFileSync(sb.data + '/config.json', JSON.stringify({ schemaVersion: 1, projects: [{ id: 'p1', name: 'repo', repoPath: sb.repo }], ui: { collapsed: {}, sidebarHidden: false }, settings: {} }))
const dev = spawn('npx', ['electron-vite', 'dev', '--', '--remote-debugging-port=9333'], { cwd: ROOT, env, stdio: 'ignore', detached: true })
let browser
try {
  for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await chromium.connectOverCDP('http://127.0.0.1:9333') } catch {} }
  const page = browser.contexts()[0].pages().find((p) => !p.url().startsWith('devtools')) ?? browser.contexts()[0].pages()[0]
  await page.waitForSelector('.sidebar', { timeout: 30000 })
  await page.waitForSelector('.project-name')
  check('dev: app loads from the Vite dev server', /^http:\/\/localhost/.test(page.url()), page.url())
  await newWorktreeButton(page, 0)
  await page.waitForFunction(() => document.querySelector('[data-testid="branch-base"] .bsel-val:not(.ph)'))
  await page.fill('input[placeholder="auth"]', 'devwt')
  await page.click('button:has-text("Create & open")')
  await waitTerm(page, /FAKE-CLAUDE-READY/)
  check('dev: create worktree -> terminal runs claude', true)
  await page.keyboard.press('Meta+Comma')
  await page.waitForSelector('[data-testid="settings-dialog"]')
  await page.waitForSelector('[data-tool="git"][data-found="true"]')
  check('dev: settings dialog + tool check work', true)
} catch (e) { check('dev ran', false, String(e).slice(0, 300)) }
finally {
  try { await browser?.close() } catch {}
  try { process.kill(-dev.pid, 'SIGTERM') } catch {}
  await sleep(1500); sb.cleanup()
}
process.exit(failed() ? 1 : 0)
