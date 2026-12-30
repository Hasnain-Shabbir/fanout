import { THREE } from '../../vendor/interchange.js'
import { GATE_X } from './world.js'

// The logo, traced from build/icon.svg (32-unit grid, y down).
function markShape() {
  const s = new THREE.Shape()
  const p = (x, y) => [(x - 16) / 6.6, (16 - y) / 6.6]
  const L = (x, y) => s.lineTo(...p(x, y))
  const Q = (cx, cy, x, y) => s.quadraticCurveTo(...p(cx, cy), ...p(x, y))
  s.moveTo(...p(2.5, 5)); L(29.5, 5); L(29.5, 9); L(12.42, 9)
  Q(12.7, 9.7, 13.08, 10.69); Q(14.55, 14, 15.5, 14); L(25.5, 14); L(25.5, 18); L(15.5, 18)
  Q(15, 18, 14.48, 17.88); Q(15.47, 23, 16.5, 23); L(21.5, 23); L(21.5, 27); L(16.5, 27)
  Q(13.21, 27, 11.68, 23.11); Q(10.98, 21.34, 10.24, 16.85); Q(9.6, 12.98, 8.8, 11.02); Q(7.74, 9, 7, 9)
  L(2.5, 9); L(2.5, 5)
  return s
}

export function createMark(scene) {
  const geometry = new THREE.ExtrudeGeometry(markShape(), { depth: 0.7, curveSegments: 48, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.1, bevelSegments: 8 })
  geometry.center()
  const face = new THREE.MeshPhysicalMaterial({ color: 0x3bc4d6, metalness: 0.55, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 2.2, emissive: 0x0b4a55, emissiveIntensity: 0.6 })
  const side = new THREE.MeshPhysicalMaterial({ color: 0xcdeff3, metalness: 1, roughness: 0.18, envMapIntensity: 2.5 })
  const logo = new THREE.Mesh(geometry, [face, side])
  logo.castShadow = true
  const icon = new THREE.Group()
  icon.add(logo)
  icon.position.set(GATE_X, 4.1, 0)

  // The junction itself: a gate the traffic drives through, on a ringed plinth.
  const neon = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x3bc4d6, emissiveIntensity: 3 })
  const steel = new THREE.MeshStandardMaterial({ color: 0x1c282e, metalness: 0.85, roughness: 0.3 })
  const gate = new THREE.Group()
  gate.position.x = GATE_X
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.16, 20, 64, Math.PI), steel)
  const light = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.035, 10, 64, Math.PI), neon)
  arch.rotation.y = light.rotation.y = Math.PI / 2
  arch.castShadow = true
  const rings = [2.1, 2.7].map((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 8, 100, Math.PI * (1.55 - i * 0.4)), neon)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.05
    gate.add(ring)
    return ring
  })
  gate.add(arch, light)
  scene.add(icon, gate)

  const update = (time, focus) => {
    icon.rotation.y = -0.28 + Math.sin(time * 0.55) * 0.3
    icon.position.y = 4.1 + Math.sin(time * 0.9) * 0.14
    rings.forEach((ring, i) => { ring.rotation.z = time * (i ? -0.35 : 0.5) })
    neon.emissiveIntensity = 2.4 + focus * 2
  }
  return { icon, update }
}
