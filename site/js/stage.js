import * as THREE from 'three'
import { createScreen, SESSIONS } from './screens.js'
import { laptopModel, markModel, statusGlyph, terminalModel } from './models.js'
import { branchGraph, debris, diffStack, vault } from './props.js'

// A pose is [x, y, z, rotX, rotY, rotZ, scale]; there is one per chapter:
// hero, problem, lanes, status, diff, privacy, get.
const GONE = [0, -9, -4, 0, 0, 0, 0]
const lane = (i) => 1.8 - i * 1.2

function terminalPoses(i) {
  const side = i % 2 ? 1 : -1
  const row = i < 2 ? 1 : -1
  return [
    [side * 2.5, row * 1.55, -1.4, row * 0.14, -side * 0.45, side * 0.05, 0.82],
    [(i - 1.5) * 0.5, (1.5 - i) * 0.35, i * 0.55 - 0.8, 0.25 - i * 0.18, (i - 1.5) * 0.38, side * (0.22 + i * 0.07), 1.05],
    [0.9, lane(i), 0.2, 0, -0.22, 0, 0.66],
    [side * 1.45, row * 1.05, 0, 0, -side * 0.14, 0, 1],
    [-2.7, lane(i), -2, 0, 0.5, 0, 0.55],
    GONE,
    [(i - 1.5) * 2.05, -1.95, 0, -0.35, -(i - 1.5) * 0.18, 0, 0.7],
  ]
}

const only = (chapters) => Array.from({ length: 7 }, (_, c) => chapters[c] ?? GONE)

export function createStage(scene, { small }) {
  const actors = []
  const tickers = []
  const add = (object, poses, idle) => {
    scene.add(object)
    actors.push({ object, poses, idle })
    return object
  }

  const screens = SESSIONS.map(createScreen)
  screens.forEach((screen, i) => {
    const terminal = add(terminalModel(screen.texture), terminalPoses(i), (o, t) => {
      o.position.y += Math.sin(t * 0.8 + i * 1.9) * 0.07
    })
    const glyph = statusGlyph(SESSIONS[i].state)
    glyph.position.set(1.3, 0.83, 0.3)
    terminal.add(glyph)
    tickers.push((t, p) => {
      screen.update(t)
      const loud = 1 + THREE.MathUtils.clamp(1 - Math.abs(p - 3), 0, 1) * 0.7
      glyph.scale.setScalar(loud)
      if (SESSIONS[i].state === 'working') glyph.rotation.z = -t * 3
      if (SESSIONS[i].state === 'needs') {
        glyph.rotation.y = t * 2
        glyph.position.y = 0.83 + Math.abs(Math.sin(t * 3)) * 0.22
      }
    })
  })

  add(markModel(), [
    [0, 0, 0.2, 0, -0.35, 0, 0.66],
    [0, 3.6, -4, 1.2, 1.5, 0.4, 0.5],
    [-2.9, 0, 0, 0, 0.3, 0, 0.45],
    GONE,
    [0, 3.2, -2, 0, 0.6, 0, 0.35],
    GONE,
    [0, 0.75, 0, 0, 0, 0, 1.1],
  ], (o, t) => { o.rotation.y += Math.sin(t * 0.5) * 0.4 })

  const graph = branchGraph()
  add(graph.group, only({ 2: [0.4, 0, -0.7, 0, -0.15, 0, 0.9] }))
  const diff = diffStack()
  add(diff.group, only({ 4: [0.5, 0, 0.2, 0.08, -0.5, 0, 1.15] }))
  const box = vault()
  add(box.group, only({ 5: [0, 0, -0.4, 0.18, -0.55, 0, 1] }), (o, t) => { o.rotation.y += Math.sin(t * 0.3) * 0.25 })
  const laptopScreen = createScreen(SESSIONS[0])
  add(laptopModel(laptopScreen.texture), only({ 5: [0, -0.9, -0.2, 0.2, -0.45, 0, 0.9] }))

  const drift = debris(small ? 60 : 150)
  scene.add(drift.group)
  tickers.push(graph.update, diff.update, box.update, (t) => laptopScreen.update(t), (t, p) => drift.update(t, p))

  const ease = (x) => x * x * (3 - 2 * x)
  const last = 6

  // progress is a chapter index with a fraction; time is frozen when motion is paused.
  function update(progress, time) {
    const from = Math.min(Math.floor(progress), last)
    const to = Math.min(from + 1, last)
    const k = ease(THREE.MathUtils.clamp((progress - from - 0.2) / 0.6, 0, 1))
    for (const { object, poses, idle } of actors) {
      const v = poses[from].map((n, j) => THREE.MathUtils.lerp(n, poses[to][j], k))
      object.position.set(v[0], v[1], v[2])
      object.rotation.set(v[3], v[4], v[5])
      object.scale.setScalar(Math.max(v[6], 0.0001))
      object.visible = v[6] > 0.01
      idle?.(object, time)
    }
    for (const tick of tickers) tick(time, progress)
  }

  return { update, redraw: () => [...screens, laptopScreen].forEach((s) => s.redraw()) }
}
