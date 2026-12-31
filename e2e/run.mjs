// Runs every e2e file in sequence against the built app (out/). Never touches real repos, real config or ~/.claude.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
let bad = 0
for (const f of ['app.e2e.mjs', 'spaces.e2e.mjs', 'lifecycle.e2e.mjs', 'm4b.e2e.mjs', 'rename.e2e.mjs', 'copy.e2e.mjs', 'swipe.e2e.mjs', 'tabdrag.e2e.mjs', 'groupfiles.e2e.mjs', 'initrepo.e2e.mjs', 'groupname.e2e.mjs', 'responsive.e2e.mjs', 'promptselect.e2e.mjs', 'appearance.e2e.mjs', 'markdown.e2e.mjs', 'keys.e2e.mjs', 'bootstrap.e2e.mjs', 'servers.e2e.mjs', 'closeguard.e2e.mjs', 'cleanup.e2e.mjs', 'diff.e2e.mjs', 'reply.e2e.mjs', 'files.e2e.mjs', 'editor.e2e.mjs', 'search.e2e.mjs', 'sidebar.e2e.mjs', 'chat.e2e.mjs', 'fileops.e2e.mjs', 'branches.e2e.mjs', 'wtname.e2e.mjs', 'model.e2e.mjs', 'worktreecopy.e2e.mjs', 'gotofile.e2e.mjs', 'offline.e2e.mjs', 'themes.e2e.mjs', 'workspaces.e2e.mjs', 'context.e2e.mjs', 'groups.e2e.mjs', 'groups-open.e2e.mjs', 'groups-new.e2e.mjs', 'compat.e2e.mjs', 'voice.e2e.mjs', 'chatread.e2e.mjs', 'limits.e2e.mjs', 'review.e2e.mjs', 'reopen.e2e.mjs']) {
  console.log(`\n== ${f}`)
  const r = spawnSync(process.execPath, [join(dir, f)], { stdio: 'inherit', timeout: 600000 })
  if (r.status !== 0) bad++
}
console.log(bad ? `\n${bad} e2e file(s) FAILED` : '\nall e2e files passed')
process.exit(bad ? 1 : 0)
