import * as THREE from 'three'
import { COLORS, material, roundedSlab } from './models.js'

// Git graph: a trunk with one branch per session and commits travelling along each.
export function branchGraph() {
  const group = new THREE.Group()
  const pulses = []
  ;[1.8, 0.6, -0.6, -1.8].forEach((y, i) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.2, 0, 0), new THREE.Vector3(-3.6, 0, 0),
      new THREE.Vector3(-2.2, y, 0), new THREE.Vector3(0, y, 0), new THREE.Vector3(3.6, y, 0),
    ])
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.035, 8), material(COLORS.cyan, { emissive: COLORS.cyan, emissiveIntensity: 0.25 })))
    for (let j = 0; j < 3; j++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), material(0xe9eeec))
      group.add(dot)
      pulses.push({ dot, curve, offset: j / 3 + i * 0.11 })
    }
  })
  const update = (time) => {
    for (const { dot, curve, offset } of pulses) curve.getPointAt((time * 0.09 + offset) % 1, dot.position)
  }
  return { group, update }
}

export function diffStack() {
  const group = new THREE.Group()
  const rows = [['r', 2.2], ['r', 1.5], ['g', 2.5], ['g', 1.3], ['g', 2.0], ['n', 0.6]]
  const tint = { r: COLORS.red, g: COLORS.green, n: COLORS.grey }
  const layers = rows.map(([kind, width], i) => {
    const layer = new THREE.Group()
    layer.add(roundedSlab(3.4, 0.36, 0.06, 0.06, material(COLORS.body, { transparent: true, opacity: 0.92 })))
    const bar = roundedSlab(width, 0.11, 0.06, 0.04, material(tint[kind], { emissive: tint[kind], emissiveIntensity: 0.25 }))
    bar.position.set(-1.45 + width / 2, 0, 0.09)
    layer.add(bar)
    layer.position.y = 1.15 - i * 0.46
    group.add(layer)
    return layer
  })
  const update = (time) => layers.forEach((layer, i) => {
    layer.position.z = Math.sin(time * 0.9 + i * 0.7) * 0.22
  })
  return { group, update }
}

// The local-only enclosure: data bounces inside and never leaves.
export function vault() {
  const group = new THREE.Group()
  const box = new THREE.BoxGeometry(5.4, 4, 4)
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: COLORS.cyan })))
  group.add(new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.05, depthWrite: false })))
  const packets = Array.from({ length: 26 }, (_, i) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), material(COLORS.cyan, { emissive: COLORS.cyan, emissiveIntensity: 0.4 }))
    group.add(mesh)
    return { mesh, speed: [0.31 + (i % 5) * 0.07, 0.23 + (i % 7) * 0.05, 0.19 + (i % 3) * 0.09], phase: i * 1.7 }
  })
  const bounce = (v) => (2 / Math.PI) * Math.asin(Math.sin(v))
  const update = (time) => {
    for (const { mesh, speed, phase } of packets) {
      mesh.position.set(bounce(time * speed[0] * 3 + phase) * 2.5, bounce(time * speed[1] * 3 + phase * 2) * 1.8, bounce(time * speed[2] * 3 + phase * 3) * 1.8)
      mesh.rotation.set(time + phase, time * 0.7, 0)
    }
  }
  return { group, update }
}

// Background drift: keycaps and commit cubes for parallax depth.
export function debris(count) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 0.12), material(COLORS.body), count)
  const rand = (n) => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x) }
  const items = Array.from({ length: count }, (_, i) => ({
    x: (rand(i + 1) - 0.5) * 26, y: rand(i + 2) * 18, z: -rand(i + 3) * 14 - 2, spin: rand(i + 4) * 2 - 1, size: 0.4 + rand(i + 5),
  }))
  const dummy = new THREE.Object3D()
  const update = (time, scroll) => {
    items.forEach((it, i) => {
      dummy.position.set(it.x, ((it.y + time * 0.18 + scroll * 2.4) % 18) - 9, it.z)
      dummy.rotation.set(time * it.spin * 0.6, time * it.spin * 0.4, it.spin)
      dummy.scale.setScalar(it.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  return { group: mesh, update }
}
