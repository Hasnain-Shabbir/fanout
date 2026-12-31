import * as THREE from 'three'

export const SESSIONS = [
  { name: 'feature-auth', state: 'working', lines: ['❯ add OAuth providers', '  Reading src/auth.ts', '  Editing providers.ts', '  Running npm test'] },
  { name: 'fix-billing', state: 'needs', lines: ['❯ fix webhook retries', '  Found the race', '  Apply this change?', '❯ 1. Yes   2. No'] },
  { name: 'chore-deps', state: 'working', lines: ['❯ bump dependencies', '  npm outdated', '  Updating vite', '  Type-checking'] },
  { name: 'refactor-api', state: 'idle', lines: ['❯ split the client', '  Moved 6 functions', '  All tests pass', '❯ _'] },
]

export const STATE = {
  working: { color: '#4cc38a', label: 'working' },
  needs: { color: '#f2b441', label: 'needs input' },
  idle: { color: '#9aa8a4', label: 'idle' },
}

const W = 512
const H = 320

function draw(ctx, session, typed) {
  const { color, label } = STATE[session.state]
  ctx.fillStyle = '#111615'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#1b2220'
  ctx.fillRect(0, 0, W, 52)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(28, 26, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = '22px "JetBrains Mono", monospace'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#e9eeec'
  ctx.fillText(session.name, 48, 27)
  ctx.fillStyle = color
  ctx.textAlign = 'right'
  ctx.fillText(label, W - 20, 27)
  ctx.textAlign = 'left'
  let left = typed
  session.lines.forEach((line, i) => {
    const part = line.slice(0, Math.max(0, left))
    left -= line.length
    ctx.fillStyle = line.startsWith('❯') ? '#3bc4d6' : '#c3ceca'
    ctx.fillText(part, 24, 96 + i * 52)
  })
}

export function createScreen(session) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const total = session.lines.join('').length
  let shown = -1
  const update = (time) => {
    // Only working sessions type; the others hold still, so motion means activity.
    const typed = session.state === 'working' ? Math.floor(time * 14) % (total + 30) : total
    if (typed === shown) return
    shown = typed
    draw(ctx, session, typed)
    texture.needsUpdate = true
  }
  update(0)
  const redraw = () => { shown = -1; update(0) }
  return { texture, update, redraw }
}
