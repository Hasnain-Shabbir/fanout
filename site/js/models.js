import * as THREE from 'three'

export const COLORS = { cyan: 0x3bc4d6, green: 0x4cc38a, amber: 0xf2b441, red: 0xe5686d, grey: 0x55625f, body: 0x252e2c, dark: 0x141a19 }

export const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.38, ...extra })

export function roundedSlab(w, h, depth, radius, mat) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + radius, y)
  s.lineTo(x + w - radius, y)
  s.quadraticCurveTo(x + w, y, x + w, y + radius)
  s.lineTo(x + w, y + h - radius)
  s.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  s.lineTo(x + radius, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - radius)
  s.lineTo(x, y + radius)
  s.quadraticCurveTo(x, y, x + radius, y)
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3 })
  geo.translate(0, 0, -depth / 2)
  return new THREE.Mesh(geo, mat)
}

export function terminalModel(texture) {
  const group = new THREE.Group()
  group.add(roundedSlab(2.6, 1.66, 0.1, 0.1, material(COLORS.body)))
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.46, 1.54), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
  screen.position.z = 0.078
  group.add(screen)
  return group
}

// The logo mark, traced from build/icon.svg (32-unit grid, y down).
export function markModel() {
  const s = new THREE.Shape()
  const p = (x, y) => [(x - 16) / 8, (16 - y) / 8]
  const move = (x, y) => s.moveTo(...p(x, y))
  const line = (x, y) => s.lineTo(...p(x, y))
  const quad = (cx, cy, x, y) => s.quadraticCurveTo(...p(cx, cy), ...p(x, y))
  move(2.5, 5); line(29.5, 5); line(29.5, 9); line(12.42, 9)
  quad(12.7, 9.7, 13.08, 10.69); quad(14.55, 14, 15.5, 14)
  line(25.5, 14); line(25.5, 18); line(15.5, 18); quad(15, 18, 14.48, 17.88)
  quad(15.47, 23, 16.5, 23); line(21.5, 23); line(21.5, 27); line(16.5, 27)
  quad(13.21, 27, 11.68, 23.11); quad(10.98, 21.34, 10.24, 16.85)
  quad(9.6, 12.98, 8.8, 11.02); quad(7.74, 9, 7, 9)
  line(2.5, 9); line(2.5, 5)
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.55, curveSegments: 32, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 5 })
  geo.center()
  return new THREE.Mesh(geo, material(COLORS.cyan, { metalness: 0.35, roughness: 0.25 }))
}

export function laptopModel(texture) {
  const group = new THREE.Group()
  const shell = material(0x8d9996, { metalness: 0.8, roughness: 0.32 })
  const base = roundedSlab(3.4, 2.2, 0.1, 0.16, shell)
  base.rotation.x = -Math.PI / 2
  group.add(base)

  const keys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.19, 0.05, 0.19), material(COLORS.dark), 14 * 5)
  const at = new THREE.Matrix4()
  for (let i = 0; i < 14 * 5; i++) {
    at.setPosition(-1.46 + (i % 14) * 0.225, 0.1, -0.8 + Math.floor(i / 14) * 0.225)
    keys.setMatrixAt(i, at)
  }
  group.add(keys)
  const pad = roundedSlab(1.2, 0.6, 0.01, 0.08, material(0x6d7976))
  pad.rotation.x = -Math.PI / 2
  pad.position.set(0, 0.085, 0.68)
  group.add(pad)

  const lid = new THREE.Group()
  lid.position.set(0, 0.08, -1.1)
  lid.rotation.x = -0.22
  const back = roundedSlab(3.4, 2.2, 0.07, 0.16, shell)
  back.position.y = 1.1
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.14, 1.96), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
  screen.position.set(0, 1.1, 0.065)
  lid.add(back, screen)
  group.add(lid)
  return group
}

export function statusGlyph(state) {
  const shapes = {
    working: () => new THREE.TorusGeometry(0.22, 0.07, 16, 40, Math.PI * 1.5),
    needs: () => new THREE.OctahedronGeometry(0.33),
    idle: () => new THREE.TorusGeometry(0.22, 0.05, 16, 40),
  }
  const color = { working: COLORS.green, needs: COLORS.amber, idle: COLORS.grey }[state]
  return new THREE.Mesh(shapes[state](), material(color, { emissive: color, emissiveIntensity: 0.35 }))
}
