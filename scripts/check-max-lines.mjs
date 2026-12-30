#!/usr/bin/env node
// Fails when a tracked source, style, test or script file is longer than MAX lines. Docs, JSON, SVG and lockfiles are exempt.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const MAX = 400
const CHECKED = /\.(ts|tsx|css|mjs|js)$/
const EXEMPT = [/\.d\.ts$/, /^out\//, /^dist\//, /^site\/vendor\//]

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && CHECKED.test(f) && !EXEMPT.some((re) => re.test(f)))

const over = files
  .map((f) => ({ f, n: readFileSync(f, 'utf8').split('\n').length - 1 }))
  .filter((x) => x.n > MAX)
  .sort((a, b) => b.n - a.n)

if (over.length) {
  console.error(`Files over ${MAX} lines (split them by feature before adding more):`)
  for (const { f, n } of over) console.error(`  ${n}  ${f}`)
  process.exit(1)
}
console.log(`check-max-lines: ${files.length} files, none over ${MAX} lines`)
