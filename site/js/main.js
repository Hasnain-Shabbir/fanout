import * as THREE from 'three'
import { createStage } from './stage.js'

const canvas = document.querySelector('#scene')
const sections = [...document.querySelectorAll('[data-chapter]')]
const toggle = document.querySelector('#motion')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) e.target.classList.add('seen')
}, { threshold: 0.15 })
document.querySelectorAll('.copy').forEach((el) => reveal.observe(el))

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0x0f1312, 11, 26)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
  scene.add(new THREE.HemisphereLight(0xdff6fa, 0x0d1110, 1.6))
  const key = new THREE.DirectionalLight(0xffffff, 2.6)
  key.position.set(3, 5, 6)
  const rim = new THREE.DirectionalLight(0x3bc4d6, 2.2)
  rim.position.set(-6, 1, -3)
  scene.add(key, rim)

  const stage = createStage(scene, { small: innerWidth < 860 })
  document.fonts.load('22px "JetBrains Mono"').then(() => { stage.redraw(); dirty = true })

  let paused = reduced.matches
  let dirty = true
  let time = paused ? 2 : 0
  let progress = 0
  let previous = performance.now()
  const pointer = { x: 0, y: 0 }

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const wide = w > 860
    // Wide screens: shift the world right of the text. Narrow: lift it above the card.
    camera.setViewOffset(w, h, wide ? -w * 0.21 : 0, wide ? 0 : h * 0.2, w, h)
    const halfWidth = wide ? 4.2 : 3.6
    const across = wide ? camera.aspect * 0.56 : camera.aspect
    camera.userData.distance = Math.max(10, halfWidth / (Math.tan(THREE.MathUtils.degToRad(20)) * across))
    scene.fog.near = camera.userData.distance + 1
    scene.fog.far = camera.userData.distance + 16
    camera.updateProjectionMatrix()
    dirty = true
  }

  const target = () => {
    const middle = scrollY + innerHeight / 2
    const centres = sections.map((s) => s.offsetTop + s.offsetHeight / 2)
    const i = centres.findLastIndex((c) => c <= middle)
    if (i < 0) return 0
    if (i === centres.length - 1) return i
    return i + (middle - centres[i]) / (centres[i + 1] - centres[i])
  }

  const frame = (now) => {
    // The first frame timestamp can precede `previous`.
    const dt = THREE.MathUtils.clamp((now - previous) / 1000, 0, 0.05)
    previous = now
    const goal = target()
    const moving = Math.abs(goal - progress) > 0.0005
    // When paused, render only on scroll or resize.
    if (paused && !moving && !dirty) return
    dirty = false
    progress = paused ? goal : THREE.MathUtils.damp(progress, goal, 6, dt)
    if (!paused) time += dt
    stage.update(progress, time)
    const d = camera.userData.distance
    camera.position.set(paused ? 0 : pointer.x * 0.9, paused ? 0 : -pointer.y * 0.6, d)
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  }

  const setPaused = (value) => {
    paused = value
    dirty = true
    toggle.textContent = paused ? 'Play motion' : 'Pause motion'
    toggle.setAttribute('aria-pressed', String(paused))
  }
  toggle.addEventListener('click', () => setPaused(!paused))
  reduced.addEventListener('change', () => setPaused(reduced.matches))
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX / innerWidth - 0.5
    pointer.y = e.clientY / innerHeight - 0.5
  })
  addEventListener('resize', resize)
  resize()
  setPaused(paused)
  renderer.setAnimationLoop(frame)
}

try {
  start()
} catch (error) {
  // No WebGL: the page is complete without the scene.
  console.warn('3D scene unavailable', error)
  canvas.remove()
  toggle.remove()
}
