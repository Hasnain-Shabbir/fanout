#!/usr/bin/env node
// Builds the "Acme Tasks" playground: two tiny git repos (api + web), a scope folder for the Groups feature, and
// ready-made situations (dirty worktree, ahead/behind, external worktree, untracked config, running servers).
// Usage: node testing/setup-playground.mjs [target-dir]      (default ~/wt-playground; refuses a non-empty dir)
// Touches nothing outside the target dir. See testing/README.md.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const target = resolve(process.argv[2] ?? join(homedir(), 'wt-playground'))
if (existsSync(target) && readdirSync(target).length > 0) {
  console.error(`Refusing: ${target} is not empty. Pick another folder or delete it (see testing/README.md, "Reset").`)
  process.exit(1)
}

const put = (file, text, mode) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
  if (mode) chmodSync(file, mode)
}
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_NAME: 'Playground', GIT_AUTHOR_EMAIL: 'pg@example.com', GIT_COMMITTER_NAME: 'Playground', GIT_COMMITTER_EMAIL: 'pg@example.com' } }).toString()

function initRepo(name, files) {
  const dir = join(target, name)
  const origin = join(target, 'origin', `${name}.git`)
  mkdirSync(dir, { recursive: true })
  mkdirSync(origin, { recursive: true })
  git(origin, 'init', '-q', '--bare', '-b', 'main')
  git(dir, 'init', '-q', '-b', 'main')
  for (const [f, t] of Object.entries(files)) put(join(dir, f), t)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'chore: initial commit')
  git(dir, 'remote', 'add', 'origin', origin)
  git(dir, 'push', '-q', '-u', 'origin', 'main')
  git(dir, 'remote', 'set-head', 'origin', 'main')
  return dir
}

// ---------------------------------------------------------------- acme-api (backend)
const api = initRepo('acme-api', {
  'package.json': JSON.stringify({ name: 'acme-api', version: '0.1.0', private: true, type: 'module', scripts: { start: 'node src/server.js', test: 'node --test' } }, null, 2) + '\n',
  '.gitignore': '.env\n.env.*\nnode_modules/\n.claude/settings.local.json\n.agents/\n',
  'README.md': '# acme-api\n\nTiny task API with no dependencies. `npm start` listens on $PORT (default 4000). `npm test` runs node:test.\n',
  'src/server.js': `import { createServer } from 'node:http'
import { listTasks, addTask } from './tasks.js'

const port = Number(process.env.PORT || 4000)
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(body)) }

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true })
  if (req.method === 'GET' && req.url === '/tasks') return json(res, 200, listTasks())
  if (req.method === 'POST' && req.url === '/tasks') {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => json(res, 201, addTask(JSON.parse(raw || '{}').title)))
    return
  }
  json(res, 404, { error: 'not found' })
}).listen(port, () => console.log('acme-api listening on :' + port))
`,
  'src/tasks.js': `const tasks = [{ id: 1, title: 'Write the scope', done: true }, { id: 2, title: 'Ship it', done: false }]
export const listTasks = () => tasks
export function addTask(title) {
  if (!title) throw new Error('title required')
  const t = { id: tasks.length + 1, title, done: false }
  tasks.push(t)
  return t
}
`,
  'src/tasks.test.js': `import test from 'node:test'
import assert from 'node:assert/strict'
import { addTask, listTasks } from './tasks.js'

test('adds a task', () => {
  const before = listTasks().length
  addTask('x')
  assert.equal(listTasks().length, before + 1)
})
`
})

// ---------------------------------------------------------------- acme-web (frontend)
const web = initRepo('acme-web', {
  'package.json': JSON.stringify({ name: 'acme-web', version: '0.1.0', private: true, type: 'module', scripts: { start: 'node server.js', test: 'node --test' } }, null, 2) + '\n',
  '.gitignore': '.env\n.env.*\nnode_modules/\n.claude/settings.local.json\n.agents/\n',
  'README.md': '# acme-web\n\nStatic task list UI served by a 15-line node server. `npm start` listens on $PORT (default 5173) and talks to acme-api on :4000.\n',
  'server.js': `import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

const port = Number(process.env.PORT || 5173)
const page = readFileSync(new URL('./public/index.html', import.meta.url))
createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page) }).listen(port, () => console.log('acme-web listening on :' + port))
`,
  'public/index.html': `<!doctype html><title>Acme Tasks</title>
<h1>Acme Tasks</h1><ul id="list"></ul>
<script src="app.js" type="module"></script>
`,
  'public/app.js': `const api = 'http://localhost:4000'
const list = document.getElementById('list')
fetch(api + '/tasks').then((r) => r.json()).then((ts) => { for (const t of ts) list.insertAdjacentHTML('beforeend', '<li>' + t.title + '</li>') })
`,
  'src/format.js': `export const label = (t) => (t.done ? '[x] ' : '[ ] ') + t.title
`,
  'src/format.test.js': `import test from 'node:test'
import assert from 'node:assert/strict'
import { label } from './format.js'

test('labels', () => assert.equal(label({ title: 'a', done: true }), '[x] a'))
`
})

// ---------------------------------------------------------------- untracked local config (for "copy into new worktrees")
for (const dir of [api, web]) {
  put(join(dir, '.env'), 'SECRET_TOKEN=playground-not-a-secret\n')
  put(join(dir, '.env.local'), 'DEBUG=1\n')
  put(join(dir, '.agents', 'notes.md'), '# local agent notes (untracked on purpose)\n')
  put(join(dir, '.claude', 'settings.local.json'), '{\n  "permissions": { "allow": [] }\n}\n')
}

// ---------------------------------------------------------------- worktrees created OUTSIDE the app (refresh test)
const wtDir = (repo) => join(target, `${repo}-worktrees`)
git(api, 'worktree', 'add', '-q', '-b', 'external/hotfix', join(wtDir('acme-api'), 'external-hotfix'), 'main')

// A worktree that is ahead of base, with uncommitted + untracked changes (diff pane, dirty remove, ±N, ↑N).
const busy = join(wtDir('acme-api'), 'busy-feature')
git(api, 'worktree', 'add', '-q', '-b', 'feature/busy', busy, 'main')
put(join(busy, 'src', 'tasks.js'), `const tasks = [{ id: 1, title: 'Write the scope', done: true }, { id: 2, title: 'Ship it', done: false }]
export const listTasks = () => tasks
export const findTask = (id) => tasks.find((t) => t.id === id)
export function addTask(title) {
  if (!title) throw new Error('title required')
  const t = { id: tasks.length + 1, title, done: false }
  tasks.push(t)
  return t
}
`)
git(busy, 'add', 'src/tasks.js')
git(busy, 'commit', '-q', '-m', 'feat(api): add findTask')
git(busy, 'push', '-q', '-u', 'origin', 'feature/busy')
put(join(busy, 'src', 'tasks.js'), `${'// TODO: persist tasks\n'}const tasks = [{ id: 1, title: 'Write the scope', done: true }, { id: 2, title: 'Ship it', done: false }]
export const listTasks = () => tasks
export const findTask = (id) => tasks.find((t) => t.id === id)
export function addTask(title) {
  if (!title) throw new Error('title is required')
  const t = { id: tasks.length + 1, title, done: false }
  tasks.push(t)
  return t
}
`) // unstaged edit on top of the commit
put(join(busy, 'NOTES.txt'), 'untracked file, shows as U in the diff pane\n')
// ahead of upstream by one more commit that is not pushed
put(join(busy, 'docs', 'api.md'), '# API\n\nGET /tasks, POST /tasks, GET /health\n')
git(busy, 'add', 'docs/api.md')
git(busy, 'commit', '-q', '-m', 'docs(api): describe endpoints')
put(join(busy, 'src', 'extra.js'), 'export const extra = 1\n')
git(busy, 'add', 'src/extra.js') // staged new file

// A worktree that is BEHIND its upstream (someone else pushed).
const behind = join(wtDir('acme-web'), 'behind-upstream')
git(web, 'worktree', 'add', '-q', '-b', 'feature/behind', behind, 'main')
put(join(behind, 'src', 'a.js'), 'export const a = 1\n')
git(behind, 'add', '-A')
git(behind, 'commit', '-q', '-m', 'feat(web): a')
git(behind, 'push', '-q', '-u', 'origin', 'feature/behind')
const other = join(target, '_other-clone')
git(target, 'clone', '-q', '-b', 'feature/behind', join(target, 'origin', 'acme-web.git'), other)
put(join(other, 'src', 'b.js'), 'export const b = 2\n')
git(other, 'add', '-A')
git(other, 'commit', '-q', '-m', 'feat(web): b')
git(other, 'push', '-q')
git(behind, 'fetch', '-q')

// A spare branch (for "create from an existing branch").
git(api, 'branch', 'spare/existing-branch')
git(web, 'branch', 'spare/existing-branch')

// ---------------------------------------------------------------- scope folder for Groups > scope import
const scope = join(target, 'acme-scope')
put(join(scope, 'README.md'), `# Acme Tasks: scope

The original scope of the product. The app only READS this folder; sessions never see it.

| File | What |
|---|---|
| [features/F01-auth.md](features/F01-auth.md) | Sign in and sessions |
| [features/F02-task-sharing.md](features/F02-task-sharing.md) | Share a task list |
`)
put(join(scope, 'features', 'F01-auth.md'), `# F01 Auth

Users sign in with email and password and stay signed in.

## Goal

A visitor can register, sign in, sign out, and the task list is private to the signed-in user.

## Tasks

- Frontend: [F01 frontend tasks](../tasks/F01-auth-frontend.md#login-screen) and [session handling](../tasks/F01-auth-frontend.md#session-handling)
- Backend: [F01 backend tasks](../tasks/F01-auth-backend.md#endpoints) and [token rules](../tasks/F01-auth-backend.md#token-rules)
- Design reference: design/ui.md › Login screen
- Also: tasks/F01-auth-backend.md › Rate limiting; design/ui.md › Error states
- Open question: [see risks](../tasks/missing-file.md#risks)

## Out of scope

Social login, password reset emails. (This section is not referenced by any task, so it must NOT be copied.)
`)
put(join(scope, 'features', 'F02-task-sharing.md'), `# F02 Task sharing

Share a task list with another user by email.

## Goal

An owner can invite a collaborator who sees the same tasks.
`)
put(join(scope, 'tasks', 'F01-auth-frontend.md'), `# F01 Auth: frontend tasks

## Login screen

- Email + password form, inline validation, disabled button while the request runs.
- On success store the token (memory only) and show the task list.
- Wrong password shows "Wrong email or password" (never which one is wrong).

## Session handling

- Keep the user signed in on reload using the refresh cookie.
- Any 401 from the API sends the user to the login screen.

## Unrelated section

This heading is NOT linked from the feature file, so it must stay out of the copy.
`)
put(join(scope, 'tasks', 'F01-auth-backend.md'), `# F01 Auth: backend tasks

## Endpoints

| Method | Path | Body | Result |
|---|---|---|---|
| POST | /auth/register | email, password | 201 {id, email} |
| POST | /auth/login | email, password | 200 {token} + refresh cookie |
| POST | /auth/logout | - | 204 |

## Token rules

- Access token lives 15 minutes, refresh token 7 days.
- Passwords are hashed (no plain text anywhere, including logs).

## Rate limiting

5 failed logins per minute per IP, then 429.
`)
put(join(scope, 'design', 'ui.md'), `# UI notes

## Login screen

Centered card, 360px wide, product logo above the form.

## Error states

Errors appear under the field, red text, never as an alert dialog.

## Empty states

Not used by F01.
`)

// ---------------------------------------------------------------- helper scripts
put(join(target, 'start-servers.sh'), `#!/bin/sh
# Starts acme-api in one worktree and acme-web in another, to test the Servers feature. Ctrl+C stops both.
# usage: ./start-servers.sh <api-worktree-dir> <web-worktree-dir>
API="\${1:-${api}}"; WEB="\${2:-${web}}"
(cd "$API" && PORT=4001 node src/server.js) &
(cd "$WEB" && PORT=5174 node server.js) &
wait
`, 0o755)

console.log(`
Playground ready: ${target}

  acme-api   ${api}
  acme-web   ${web}
  scope      ${scope}   (use as the Groups scope folder)

Already set up for you:
  acme-api-worktrees/external-hotfix   created outside the app (appears after a refresh)
  acme-api-worktrees/busy-feature      staged + unstaged + untracked changes, 1 commit not pushed (diff, ±N, ↑1, blocked remove)
  acme-web-worktrees/behind-upstream   1 commit behind its upstream (↓1)
  branch spare/existing-branch         in both repos (create a worktree from an existing branch)
  .env, .env.local, .agents/, .claude/settings.local.json   untracked in both main checkouts (copy-into-worktree test)

Next: open testing/README.md and follow "Run the app against the playground".
`)
