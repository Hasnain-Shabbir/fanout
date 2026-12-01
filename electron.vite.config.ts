import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const ICONS_DIR = resolve('node_modules/material-icon-theme/icons')

/** Serves the Material Icon Theme SVGs at ./material-icons/ in dev and copies them into the build as plain files. */
function materialIcons(): Plugin {
  return {
    name: 'material-icons',
    configureServer(server) {
      server.middlewares.use('/material-icons', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''))
        if (!/^[A-Za-z0-9_.-]+\.svg$/.test(name)) return next()
        try {
          res.setHeader('Content-Type', 'image/svg+xml')
          res.end(readFileSync(resolve(ICONS_DIR, name)))
        } catch {
          next()
        }
      })
    },
    generateBundle() {
      for (const f of readdirSync(ICONS_DIR)) {
        if (f.endsWith('.svg')) this.emitFile({ type: 'asset', fileName: `material-icons/${f}`, source: readFileSync(resolve(ICONS_DIR, f)) })
      }
    }
  }
}

// node-pty is a native module: it must stay external (not bundled) in main.
export default defineConfig({
  main: {
    build: { rollupOptions: { external: ['node-pty'] } },
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    plugins: [react(), materialIcons()],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  }
})
