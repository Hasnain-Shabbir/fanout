import { THREE, RoomEnvironment } from '../../vendor/interchange.js'

export const LANE_Z = [-3.4, 0, 3.4]
export const GATE_X = 0
export const smooth = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const seeded = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }

const glow = (color, intensity) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity })

// A flat strip following z(x), used for tarmac and for the light lines on it.
function ribbon(x0, x1, z, width, y, material) {
  const steps = 120
  const points = []
  const index = []
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps
    points.push(x, y, z(x) - width / 2, x, y, z(x) + width / 2)
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

export const laneZ = (lane, x) => LANE_Z[lane] * smooth(0.6, 6.5, x)

export function createWorld(renderer, scene) {
  scene.background = new THREE.Color(0x070a0c)
  scene.fog = new THREE.Fog(0x070a0c, 24, 58)
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.35

  scene.add(new THREE.HemisphereLight(0x9fd8e4, 0x0a0d0f, 0.8))
  const sun = new THREE.DirectionalLight(0xfff1e0, 2.4)
  sun.position.set(-6, 14, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 14, bottom: -14, near: 1, far: 40 })
  sun.shadow.radius = 4
  sun.shadow.bias = -0.0004
  const gateLight = new THREE.PointLight(0x3bc4d6, 12, 12, 1.8)
  gateLight.position.set(GATE_X, 1.2, 0)
  scene.add(sun, gateLight)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 100), new THREE.MeshStandardMaterial({ color: 0x0b1013, roughness: 0.75, metalness: 0.3 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  const tarmac = new THREE.MeshStandardMaterial({ color: 0x182126, roughness: 0.55, metalness: 0.35 })
  const edge = glow(0x3bc4d6, 2.2)
  const dash = glow(0x9fdbe4, 0.7)
  LANE_Z.forEach((_, lane) => {
    const z = (x) => laneZ(lane, x)
    scene.add(ribbon(0, 34, z, 1.7, 0.012 + lane * 0.001, tarmac))
    for (const side of [-0.85, 0.85]) scene.add(ribbon(5.5, 34, (x) => z(x) + side, 0.045, 0.02, edge))
    for (let x = 6; x < 32; x += 1.5) scene.add(ribbon(x, x + 0.6, z, 0.05, 0.022, dash))
  })
  scene.add(ribbon(-4.5, 0, () => 0, 1.7, 0.016, tarmac))

  // Broken markings at every angle: the unstructured side has no lanes.
  const broken = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.01, 0.06), glow(0xe5686d, 0.5), 46)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 46; i++) {
    dummy.position.set(-3.5 - seeded(i + 1) * 17, 0.015, (seeded(i + 2) - 0.5) * 13)
    dummy.rotation.y = seeded(i + 3) * Math.PI
    dummy.updateMatrix()
    broken.setMatrixAt(i, dummy.matrix)
  }
  scene.add(broken)
}
