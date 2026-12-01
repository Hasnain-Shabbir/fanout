# Do Not Start the App on Your Own

Never run `npm run dev`, `npm run e2e:dev`, or kill/relaunch the running app unless the user asks. If the app looks stale, tell the user. `npm test`, `npm run typecheck` and `npm run build` are fine. `npm run e2e` launches real Electron windows, so run it only when asked or when a change needs it.
