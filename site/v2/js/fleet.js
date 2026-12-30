import { THREE, GLTFLoader } from '../../vendor/interchange.js'
import { laneZ, seeded, smooth } from './world.js'

const MODELS = ['truck', 'delivery', 'van', 'sedan', 'taxi', 'suv', 'hatchback-sports', 'delivery-flat', 'truck-flat']
const SWITCH = 0.55
const COUNT = 24

// Recolours the kit's shared palette: one look before the gate, one after.
function repaint(source, map) {
  const canvas = document.createElement('canvas')
  canvas.width = source.image.width
  canvas.height = source.image.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(source.image, 0, 0)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < data.data.length; i += 4) {
    const [r, g, b] = data.data.subarray(i, i + 3)
    data.data.set(map(r, g, b, (r * 0.3 + g * 0.59 + b * 0.11) / 255), i)
  }
  ctx.putImageData(data, 0, 0)
  const texture = source.clone()
  texture.source = new THREE.TextureSource(canvas)
  texture.needsUpdate = true
  return texture
}

const messy = (r, g, b) => [r * 0.85 + 20, g * 0.62, b * 0.6]
const clean = (r, g, b, l) => {
  if (l < 0.35) return [12 + l * 60, 30 + l * 90, 36 + l * 100]
  const t = smooth(0.55, 0.9, l)
  return [59 + t * 180, 196 + t * 52, 214 + t * 36]
}

function position(i, u, out) {
  const lane = i % 3
  if (u >= SWITCH) {
    const x = THREE.MathUtils.lerp(-1.8, 24, (u - SWITCH) / (1 - SWITCH))
    return out.set(x, 0, laneZ(lane, x))
  }
  const k = u / SWITCH
  const loose = 1 - smooth(0.68, 0.99, k)
  const x = THREE.MathUtils.lerp(-19 - seeded(i) * 4, -1.8, k)
  const home = (seeded(i + 7) - 0.5) * 13
  const swerve = Math.sin(k * (7 + seeded(i + 3) * 6) + i) * 2.8
  return out.set(x, Math.abs(Math.sin(k * 40 + i)) * 0.09 * loose, (home + swerve) * loose)
}

export async function createFleet(scene) {
  const loader = new GLTFLoader()
  const kit = await Promise.all(MODELS.map((name) => loader.loadAsync(new URL(`../models/${name}.glb`, import.meta.url).href)))
  let palette
  kit[0].scene.traverse((o) => { palette ??= o.material?.map })
  const paint = (map) => new THREE.MeshPhysicalMaterial({ map: repaint(palette, map), roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.2 })
  const before = paint(messy)
  const after = paint(clean)

  const lamp = (color) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 3.5 })
  const lamps = { green: lamp(0x4cc38a), amber: lamp(0xf2b441), red: lamp(0xe5686d) }
  const orb = new THREE.SphereGeometry(0.11, 12, 10)
  const beam = new THREE.BoxGeometry(0.16, 0.1, 0.05)
  const headlight = lamp(0xfff3d0)

  const cars = Array.from({ length: COUNT }, (_, i) => {
    const car = new THREE.Group()
    const body = kit[(i * 4) % kit.length].scene.clone(true)
    const meshes = []
    body.traverse((o) => { if (o.isMesh) { o.castShadow = true; meshes.push(o) } })
    body.scale.setScalar(0.6)
    const status = new THREE.Mesh(orb, lamps.red)
    status.position.y = 1.55
    car.add(body, status)
    const size = new THREE.Box3().setFromObject(body)
    for (const x of [-0.24, 0.24]) {
      const light = new THREE.Mesh(beam, headlight)
      light.position.set(x, 0.34, size.max.z + 0.01)
      car.add(light)
    }
    scene.add(car)
    return { car, meshes, status, tidy: null }
  })

  const here = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const update = (time) => {
    cars.forEach((c, i) => {
      const u = (i / COUNT + time * 0.042) % 1
      position(i, u, here)
      position(i, Math.min(u + 0.006, 0.9999), ahead)
      c.car.position.copy(here)
      const fishtail = u < SWITCH ? Math.sin(time * 3 + i * 2) * 0.9 * (1 - smooth(0.3, 0.55, u)) : 0
      // The kit's vehicles face +Z.
      c.car.rotation.y = Math.atan2(ahead.x - here.x, ahead.z - here.z) + fishtail
      c.car.scale.setScalar(Math.max(0.001, smooth(0, 0.04, u) * (1 - smooth(0.96, 1, u))))
      const tidy = u >= SWITCH - 0.02
      if (tidy !== c.tidy) {
        c.tidy = tidy
        for (const mesh of c.meshes) mesh.material = tidy ? after : before
        c.status.material = tidy ? (i === 4 ? lamps.amber : lamps.green) : lamps.red
      }
      c.status.position.y = 1.55 + Math.sin(time * 3 + i) * 0.06
    })
  }
  return { update }
}
