import { THREE } from '../../vendor/interchange.js'
import { LANE_Z, seeded } from './world.js'

function tag(text, color) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const font = '600 40px Inter, system-ui, sans-serif'
  ctx.font = font
  canvas.width = Math.ceil(ctx.measureText(text).width) + 96
  canvas.height = 84
  ctx.fillStyle = 'rgba(10,16,19,.92)'
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(3, 3, canvas.width - 6, 78, 39)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(42, 42, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = font
  ctx.fillStyle = '#eef4f3'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 66, 44)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
  sprite.scale.set(canvas.width / 150, canvas.height / 150, 1)
  return sprite
}

export function createTags(scene) {
  const loose = ['which tab was that?', 'did it ask me something?', 'who changed 40 files?', 'wip-final-2', 'is it still running?']
  const floating = loose.map((text, i) => {
    const sprite = tag(text, '#e5686d')
    sprite.position.set(-6 - i * 2.2, 2 + seeded(i + 4) * 1.6, (seeded(i + 9) - 0.5) * 8)
    scene.add(sprite)
    return { sprite, y: sprite.position.y, x: sprite.position.x }
  })
  const signs = [['feature-auth', '#4cc38a'], ['fix-billing · needs you', '#f2b441'], ['chore-deps', '#4cc38a']]
  signs.forEach(([text, color], i) => {
    const sprite = tag(text, color)
    sprite.position.set(9 + i * 1.6, 2.3, LANE_Z[i])
    scene.add(sprite)
  })
  const update = (time) => floating.forEach(({ sprite, x, y }, i) => {
    sprite.position.x = x + Math.sin(time * 1.7 + i * 3) * 0.35
    sprite.position.y = y + Math.sin(time * 2.3 + i) * 0.25
    sprite.material.rotation = Math.sin(time * 2 + i * 2) * 0.09
  })
  return { update }
}
