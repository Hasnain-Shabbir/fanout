// Compiles the mic button's helper (native/fanout-speech.swift) for both Mac architectures into build/speech/.
// The target is macOS 26 because SpeechAnalyzer needs it; on older systems the app just hides the button.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const out = join(root, 'build/speech')
mkdirSync(out, { recursive: true })
const slices = ['arm64', 'x86_64'].map((arch) => {
  const file = join(out, `fanout-speech.${arch}`)
  execFileSync('swiftc', ['-O', '-target', `${arch}-apple-macos26.0`, join(root, 'native/fanout-speech.swift'), '-o', file], { stdio: 'inherit' })
  return file
})
execFileSync('lipo', ['-create', ...slices, '-output', join(out, 'fanout-speech')], { stdio: 'inherit' })
for (const file of slices) rmSync(file)
console.log('Built build/speech/fanout-speech')
