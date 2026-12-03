// Choosing a folder that is not a git repository: declined = untouched; accepted = git init -b main + one empty commit + project added.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, closeApp, failed, launch, makeSandbox, sleep, stubFolderPicker } from './harness.mjs'

const sb = makeSandbox('initrepo')
const plain = join(sb.root, 'plain-folder')
mkdirSync(plain)
writeFileSync(join(plain, 'notes.txt'), 'hello')
const ident = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const { app, page, pid } = await launch(sb, { extraEnv: ident })
const git = (...a) => execFileSync('git', a, { cwd: plain }).toString().trim()
try {
  await stubFolderPicker(app, plain)
  let message = ''
  page.once('dialog', (d) => { message = d.message(); void d.dismiss() })
  await page.click('[data-testid="add-project"]')
  await sleep(500)
  check('the confirm names the folder and both commands', message.includes('plain-folder') && message.includes('git init -b main') && message.includes('--allow-empty'), message)
  check('declining leaves the folder untouched', !existsSync(join(plain, '.git')))
  check('declining adds no project', !existsSync(join(sb.data, 'config.json')) || JSON.parse(readFileSync(join(sb.data, 'config.json'), 'utf8')).projects.length === 0)

  page.once('dialog', (d) => void d.accept())
  await page.click('[data-testid="add-project"]')
  await page.waitForSelector('text=plain-folder', { timeout: 15000 })
  check('accepting adds the project', true)
  check('the branch is main', git('rev-parse', '--abbrev-ref', 'HEAD') === 'main')
  check('there is exactly one commit and it is empty', git('rev-list', '--count', 'HEAD') === '1' && git('ls-tree', '-r', 'HEAD') === '')
  check('the user’s file was not added or changed', git('status', '--porcelain').includes('?? notes.txt'))
} catch (e) {
  check('init flow ran without exception', false, String(e))
} finally {
  await closeApp(app, pid, 'initrepo')
  sb.cleanup()
}
process.exit(failed() ? 1 : 0)
