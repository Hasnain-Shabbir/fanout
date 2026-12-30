import { THREE } from '../../vendor/interchange.js'
import { smooth } from './world.js'

// One shot per story beat: where the camera stands and what it looks at.
const SHOTS = [
  { from: [-1.3, 9.6, 17.5], at: [0, 5.9, 0], halfWidth: 8.5 },
  { from: [-15, 6, 11], at: [-8, 0.6, 0], halfWidth: 7.5 },
  { from: [-7.5, 3.6, 9], at: [0.5, 2.2, 0], halfWidth: 5 },
  { from: [1, 9, 12], at: [8.5, 0, 0], halfWidth: 7 },
]

export function createCamera() {
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 120)
  const from = new THREE.Vector3()
  const at = new THREE.Vector3()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()

  // progress runs 0..3 across the beats; intro runs 0..1 on first load.
  function update(progress, intro, pointer) {
    const i = Math.min(Math.floor(progress), SHOTS.length - 2)
    const k = smooth(0.15, 0.85, progress - i)
    const s = SHOTS[i]
    const e = SHOTS[i + 1]
    from.lerpVectors(a.fromArray(s.from), b.fromArray(e.from), k)
    at.lerpVectors(a.fromArray(s.at), b.fromArray(e.at), k)
    // Stand further back on narrow screens so the shot keeps its width.
    const half = THREE.MathUtils.lerp(s.halfWidth, e.halfWidth, k)
    const needed = (half * 0.78) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect)
    const stretch = Math.max(1, needed / from.distanceTo(at))
    from.sub(at).multiplyScalar(stretch * (1 + (1 - intro) * 0.9)).add(at)
    from.x += pointer.x * 1.4
    from.y += (1 - intro) * 7 - pointer.y * 0.8
    camera.position.copy(from)
    camera.lookAt(at)
    return camera.position.distanceTo(at)
  }

  return { camera, update }
}
