import { THREE, gsap, ScrollTrigger, Lenis, EffectComposer, RenderPass, EffectPass, BloomEffect, VignetteEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode } from '../../vendor/interchange.js'
import { createWorld } from './world.js'
import { createMark } from './mark.js'
import { createFleet } from './fleet.js'
import { createTags } from './tags.js'
import { createCamera } from './camera.js'
import { createType } from './type.js'

gsap.registerPlugin(ScrollTrigger)

async function start() {
  const canvas = document.querySelector('#scene')
  const toggle = document.querySelector('#motion')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false })
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.5 : 1.75))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  createWorld(renderer, scene)
  const mark = createMark(scene)
  const fleet = await createFleet(scene)
  const tags = createTags(scene)
  const { camera, update: frameCamera } = createCamera()

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType })
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new EffectPass(camera,
    new BloomEffect({ mipmapBlur: true, intensity: 1.1, luminanceThreshold: 0.75, radius: 0.72 }),
    new VignetteEffect({ darkness: 0.62, offset: 0.25 }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
    new SMAAEffect()))

  const type = createType()
  const state = { progress: 0, shown: 0, intro: reduced ? 1 : 0, time: 9, paused: reduced }
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 }

  ScrollTrigger.create({ trigger: '#story', start: 'top top', end: 'bottom bottom', onUpdate: (self) => { state.progress = self.progress * 3 } })
  const lenis = reduced ? null : new Lenis()
  lenis?.on('scroll', ScrollTrigger.update)

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    composer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  const setPaused = (paused) => {
    state.paused = paused
    toggle.textContent = paused ? 'Play motion' : 'Pause motion'
    type.pauseShine(paused)
  }
  toggle.addEventListener('click', () => { state.intro = 1; setPaused(!state.paused) })
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX / innerWidth - 0.5
    pointer.y = e.clientY / innerHeight - 0.5
  })
  addEventListener('resize', resize)
  resize()
  type.show(0, !reduced)
  setPaused(reduced)
  if (!reduced) gsap.to(state, { intro: 1, duration: 3.2, ease: 'power3.inOut' })

  gsap.ticker.add((seconds) => {
    lenis?.raf(seconds * 1000)
  })
  let previous = performance.now()
  renderer.setAnimationLoop((now) => {
    const dt = THREE.MathUtils.clamp((now - previous) / 1000, 0, 0.05)
    previous = now
    if (!state.paused) state.time += dt
    state.shown = state.paused ? state.progress : THREE.MathUtils.damp(state.shown, state.progress, 5, dt)
    pointer.sx = state.paused ? 0 : THREE.MathUtils.damp(pointer.sx, pointer.x, 3, dt)
    pointer.sy = state.paused ? 0 : THREE.MathUtils.damp(pointer.sy, pointer.y, 3, dt)
    type.show(Math.round(state.shown), !state.paused)
    fleet.update(state.time)
    tags.update(state.time)
    mark.update(state.time, Math.max(0, 1 - Math.abs(state.shown - 2)))
    // Fog follows the camera, or distant (narrow screen) shots fade to black.
    const distance = frameCamera(state.shown, state.intro, { x: pointer.sx, y: pointer.sy })
    scene.fog.near = distance + 6
    scene.fog.far = distance + 40
    composer.render(dt)
  })
  document.documentElement.classList.add('ready')
}

start().catch((error) => {
  // No WebGL or a failed model: the story still reads as a plain page.
  console.warn('3D scene unavailable', error)
  document.documentElement.classList.add('no-webgl')
  document.querySelector('#scene').remove()
})
