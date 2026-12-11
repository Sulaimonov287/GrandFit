/**
 * A small procedural 3D athlete (three.js primitives, no model files) + pose / ground solver.
 *
 * Pose parameters (degrees, see motions.js):
 *   root:  pitch (+ = lean forward, 90 = face down, -90 = on the back), yaw, roll (+ = right side down),
 *          spin (turn around the body's own long axis), lift (m), x, z (m)
 *   torso: bend (+ forward), twist (+ to the left), lean (+ to the left), nod (+ chin down), turn, shrug (0..1)
 *   limbs (suffix L / R, or none for both):
 *          sh / hip     — elevation: 0 hangs down, 90 horizontal, 180 up, negative goes back
 *          shAz / hipAz — plane: 0 in front, 90 out to the side
 *          shTw / hipTw — twist around the limb, elbow / knee (+ bend), ankle (+ toes down)
 */
import * as THREE from 'three'

const D = THREE.MathUtils.degToRad
export const BAR_Y = 2.3

export const LOOKS = {
  alex: { name: 'Алекс', skin: '#e2a77f', shirt: '#4f46e5', shorts: '#1e293b', shoes: '#f8fafc', sole: '#475569', hair: '#2a1a12', ponytail: false },
  mira: { name: 'Мира', skin: '#f0c2a0', shirt: '#ec4899', shorts: '#312e81', shoes: '#f8fafc', sole: '#475569', hair: '#7a4320', ponytail: true },
}

export const GLOBAL = ['pitch', 'yaw', 'roll', 'spin', 'lift', 'x', 'z', 'bend', 'twist', 'lean', 'nod', 'turn', 'shrug']
export const SIDED = ['sh', 'shAz', 'shTw', 'elbow', 'hip', 'hipAz', 'hipTw', 'knee', 'ankle']
export const PARAMS = [...GLOBAL, ...SIDED.map((p) => `${p}L`), ...SIDED.map((p) => `${p}R`)]
export const IDX = Object.fromEntries(PARAMS.map((p, i) => [p, i]))
const BASE = { sh: 6, shAz: 90, elbow: 8, knee: 3 }

/** key object -> flat number array */
export function expand(key) {
  return PARAMS.map((p) => {
    if (p in key) return key[p]
    const side = p.at(-1)
    const name = SIDED.includes(p.slice(0, -1)) && (side === 'L' || side === 'R') ? p.slice(0, -1) : p
    return key[name] ?? BASE[name] ?? 0
  })
}

const ease = { smooth: (u) => u * u * u * (u * (u * 6 - 15) + 10), linear: (u) => u, sine: (u) => 0.5 - 0.5 * Math.cos(Math.PI * u) }

/** compile a motion: keys -> arrays, segment times */
export function compile(motion) {
  const keys = motion.keys.map(expand)
  const durs = motion.keys.map((k) => k.d ?? 1)
  if (keys.length === 1) durs[0] = 1
  const total = durs.reduce((a, b) => a + b, 0)
  return { ...motion, _keys: keys, _durs: durs, _total: total, _ease: ease[motion.ease || 'smooth'] }
}

/** pose (array) at phase 0..1 */
export function sample(m, phase, out = new Array(PARAMS.length)) {
  const keys = m._keys
  if (keys.length === 1) {
    for (let i = 0; i < out.length; i++) out[i] = keys[0][i]
    return out
  }
  let t = (((phase % 1) + 1) % 1) * m._total
  let i = 0
  while (i < keys.length - 1 && t >= m._durs[i]) {
    t -= m._durs[i]
    i++
  }
  const a = keys[i]
  const b = keys[(i + 1) % keys.length]
  const u = m._durs[i] ? m._ease(Math.min(1, t / m._durs[i])) : 1
  for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * u
  return out
}

// ---------------------------------------------------------------- building
const mats = (look) => {
  const m = (color, rough = 0.62) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 })
  return { skin: m(look.skin, 0.55), shirt: m(look.shirt), shorts: m(look.shorts), shoes: m(look.shoes, 0.5), sole: m(look.sole), hair: m(look.hair, 0.8), eye: m('#111827', 0.3), glove: m('#dc2626', 0.4) }
}

function capsule(r, len, mat, { up = false, sx = 1, sz = 1, y = 0 } = {}) {
  const g = new THREE.CapsuleGeometry(r, len, 6, 16)
  g.translate(0, up ? len / 2 : -len / 2, 0)
  const mesh = new THREE.Mesh(g, mat)
  mesh.scale.set(sx, 1, sz)
  mesh.position.y = y
  mesh.castShadow = true
  return mesh
}

function group(parent, x = 0, y = 0, z = 0, name) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  if (name) g.name = name
  parent.add(g)
  return g
}

function marker(parent, kind, r, x = 0, y = 0, z = 0) {
  const o = group(parent, x, y, z)
  o.userData.marker = { kind, r }
  return o
}

export function buildRig(lookName = 'alex') {
  const look = LOOKS[lookName] || LOOKS.alex
  const M = mats(look)
  const root = new THREE.Group()
  const markers = []
  const mk = (...a) => markers.push(marker(...a))

  // pelvis
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), M.shorts)
  pelvis.scale.set(1.22, 0.8, 0.95)
  pelvis.castShadow = true
  root.add(pelvis)
  mk(root, 'butt', 0.11, 0, -0.03, -0.04)

  // torso
  const spine = group(root, 0, 0.04, 0)
  spine.add(capsule(0.12, 0.12, M.shirt, { up: true, sx: 1.15, sz: 0.85 }))
  mk(spine, 'back', 0.12, 0, 0.1, 0)
  const chest = group(spine, 0, 0.2, 0)
  chest.add(capsule(0.14, 0.1, M.shirt, { up: true, sx: 1.32, sz: 0.9, y: 0.02 }))
  mk(chest, 'back', 0.14, 0, 0.13, 0)

  // head
  const neck = group(chest, 0, 0.3, 0)
  neck.add(capsule(0.05, 0.05, M.skin, { up: true }))
  const head = group(neck, 0, 0.07, 0)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 28, 20), M.skin)
  skull.position.y = 0.12
  skull.scale.set(0.95, 1, 0.98)
  skull.castShadow = true
  head.add(skull)
  const hairGeo = new THREE.SphereGeometry(0.158, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)
  const hair = new THREE.Mesh(hairGeo, M.hair)
  hair.position.set(0, 0.125, -0.012)
  hair.rotation.x = -0.42
  hair.scale.set(0.97, 1, 1)
  hair.castShadow = true
  head.add(hair)
  if (look.ponytail) {
    const tail = capsule(0.045, 0.14, M.hair)
    tail.position.set(0, 0.2, -0.14)
    tail.rotation.x = 0.5
    head.add(tail)
  }
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), M.eye)
    eye.position.set(0.052 * s, 0.13, 0.138)
    head.add(eye)
  }
  mk(head, 'head', 0.15, 0, 0.12, 0)

  const sides = {}
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    // arm
    const shoulder = group(chest, 0.2 * s, 0.2, 0)
    shoulder.userData.baseY = 0.2
    shoulder.add(capsule(0.062, 0.07, M.shirt))
    shoulder.add(capsule(0.052, 0.24, M.skin))
    const elbow = group(shoulder, 0, -0.29, 0)
    elbow.add(capsule(0.046, 0.21, M.skin))
    mk(elbow, 'elbows', 0.05, 0, -0.07, 0)
    const hand = group(elbow, 0, -0.26, 0)
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), M.skin)
    fist.scale.set(0.9, 1.1, 1)
    fist.castShadow = true
    hand.add(fist)
    mk(hand, 'hands', 0.05)

    // leg
    const hip = group(root, 0.1 * s, -0.05, 0)
    hip.add(capsule(0.088, 0.15, M.shorts))
    hip.add(capsule(0.077, 0.35, M.skin))
    const knee = group(hip, 0, -0.4, 0)
    knee.add(capsule(0.062, 0.35, M.skin))
    mk(knee, 'knees', 0.065, 0, 0, 0.02)
    const ankle = group(knee, 0, -0.4, 0)
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.07, 0.25), M.shoes)
    shoe.position.set(0, -0.035, 0.05)
    shoe.castShadow = true
    ankle.add(shoe)
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.255), M.sole)
    sole.position.set(0, -0.072, 0.05)
    ankle.add(sole)
    mk(ankle, 'feet', 0, 0, -0.08, -0.07)
    mk(ankle, 'toes', 0, 0, -0.08, 0.17)
    sides[side] = { shoulder, elbow, hand, fist, hip, knee, ankle, s }
  }

  return { root, spine, chest, neck, head, sides, markers, mats: M, look }
}

// ---------------------------------------------------------------- posing
const qa = new THREE.Quaternion()
const qb = new THREE.Quaternion()
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)

function limb(node, e, a, tw, s) {
  node.quaternion.setFromAxisAngle(Y, D(s * a))
  node.quaternion.multiply(qa.setFromAxisAngle(X, D(-e)))
  if (tw) node.quaternion.multiply(qa.setFromAxisAngle(Y, D(s * tw)))
}

function rootQuat(rig, p) {
  const q = rig.root.quaternion.setFromAxisAngle(Y, D(p[IDX.yaw]))
  q.multiply(qb.setFromAxisAngle(X, D(p[IDX.pitch])))
  q.multiply(qb.setFromAxisAngle(Z, D(p[IDX.roll])))
  q.multiply(qb.setFromAxisAngle(Y, D(p[IDX.spin])))
}

export function applyPose(rig, p) {
  rootQuat(rig, p)
  const half = (k) => D(p[IDX[k]] / 2)
  rig.spine.rotation.set(half('bend'), half('twist'), -half('lean'))
  rig.chest.rotation.set(half('bend'), half('twist'), -half('lean'))
  rig.neck.rotation.set(D(p[IDX.nod] * 0.4), D(p[IDX.turn] * 0.4), 0)
  rig.head.rotation.set(D(p[IDX.nod] * 0.6), D(p[IDX.turn] * 0.6), 0)
  for (const side of ['L', 'R']) {
    const n = rig.sides[side]
    const v = (k) => p[IDX[k + side]]
    n.shoulder.position.y = n.shoulder.userData.baseY + p[IDX.shrug] * 0.05
    limb(n.shoulder, v('sh'), v('shAz'), v('shTw'), n.s)
    n.elbow.rotation.set(D(-v('elbow')), 0, 0)
    limb(n.hip, v('hip'), v('hipAz'), v('hipTw'), n.s)
    n.knee.rotation.set(D(v('knee')), 0, 0)
    n.ankle.rotation.set(D(v('ankle')), 0, 0)
  }
}

const tmp = new THREE.Vector3()
function minY(rig, kinds) {
  let m = Infinity
  for (const o of rig.markers) {
    const { kind, r } = o.userData.marker
    if (kinds && !kinds.includes(kind)) continue
    o.getWorldPosition(tmp)
    m = Math.min(m, tmp.y - r)
  }
  return m
}

function avgY(rig, kind) {
  let s = 0
  let n = 0
  for (const o of rig.markers) {
    if (o.userData.marker.kind !== kind) continue
    o.getWorldPosition(tmp)
    s += tmp.y
    n++
  }
  return n ? s / n : 0
}

/** Balance: turn the body (pitch or roll) until both contact groups touch the same level (push-ups, planks, bridges). */
function balance(rig, p, { a, b, axis = 'pitch', range }) {
  const k = IDX[axis]
  const f = (angle) => {
    p[k] = angle
    rootQuat(rig, p)
    rig.root.updateMatrixWorld(true)
    return minY(rig, [a]) - minY(rig, [b])
  }
  let [lo, hi] = range
  let flo = f(lo)
  const fhi = f(hi)
  if (Math.sign(flo) === Math.sign(fhi)) {
    p[k] = Math.abs(flo) < Math.abs(fhi) ? lo : hi
  } else {
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      const fm = f(mid)
      if (Math.sign(fm) === Math.sign(flo)) {
        lo = mid
        flo = fm
      } else hi = mid
    }
    p[k] = (lo + hi) / 2
  }
  rootQuat(rig, p)
}

/** Pose the rig and put it on the floor / bench / bar. */
export function solve(rig, motion, p) {
  rig.root.position.set(p[IDX.x], 0, p[IDX.z])
  applyPose(rig, p)
  rig.root.updateMatrixWorld(true)
  if (motion.balance) {
    balance(rig, p, motion.balance)
    rig.root.updateMatrixWorld(true)
  }
  const g = motion.ground
  let y
  if (g === 'hang') y = BAR_Y - avgY(rig, 'hands')
  else if (g && typeof g === 'object') y = g.y - minY(rig, g.by)
  else y = -minY(rig)
  rig.root.position.y = y + p[IDX.lift]
  rig.root.updateMatrixWorld(true)
}

// ---------------------------------------------------------------- equipment
const metal = () => new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.3, metalness: 0.8 })
const iron = () => new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.55, metalness: 0.3 })

function cyl(r, len, mat, axis = 'x') {
  const g = new THREE.CylinderGeometry(r, r, len, 24)
  if (axis === 'x') g.rotateZ(Math.PI / 2)
  if (axis === 'z') g.rotateX(Math.PI / 2)
  const m = new THREE.Mesh(g, mat)
  m.castShadow = true
  return m
}

function dumbbell(axis = 'x') {
  const g = new THREE.Group()
  g.add(cyl(0.017, 0.17, metal(), axis))
  for (const s of [1, -1]) {
    const plate = cyl(0.058, 0.055, iron(), axis)
    plate.position[axis] = 0.09 * s
    g.add(plate)
  }
  return g
}

function barbell() {
  const g = new THREE.Group()
  g.add(cyl(0.015, 1.6, metal()))
  for (const s of [1, -1]) {
    const plate = cyl(0.19, 0.05, new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5 }))
    plate.position.x = 0.6 * s
    g.add(plate)
    const collar = cyl(0.03, 0.04, metal())
    collar.position.x = 0.56 * s
    g.add(collar)
  }
  return g
}

const hands = (rig) => {
  const l = rig.sides.L.hand.getWorldPosition(new THREE.Vector3())
  const r = rig.sides.R.hand.getWorldPosition(new THREE.Vector3())
  return { l, r, mid: l.clone().add(r).multiplyScalar(0.5) }
}

/** Equipment for a motion. Returns objects with update() called after every solve. */
export function buildProps(list, rig, world, motion) {
  const out = []
  const add = (obj, update) => {
    world.add(obj)
    out.push({ obj, update })
  }
  for (const name of list || []) {
    if (name === 'dumbbells' || name === 'dumbbells_neutral') {
      for (const side of ['L', 'R']) {
        const d = dumbbell(name === 'dumbbells' ? 'x' : 'z')
        d.position.y = -0.01
        rig.sides[side].hand.add(d)
      }
    } else if (name === 'dumbbell') {
      const d = dumbbell('y')
      add(d, () => d.position.copy(hands(rig).mid))
    } else if (name === 'barbell') {
      const b = barbell()
      add(b, () => {
        const h = hands(rig)
        b.position.copy(h.mid)
        b.quaternion.setFromUnitVectors(X, h.l.sub(h.r).normalize())
      })
    } else if (name === 'kettlebell') {
      const k = new THREE.Group()
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), iron())
      bell.position.y = -0.13
      bell.castShadow = true
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 10, 24, Math.PI), iron())
      handle.position.y = -0.06
      k.add(bell, handle)
      add(k, () => k.position.copy(hands(rig).mid))
    } else if (name === 'ball') {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.7 }))
      b.castShadow = true
      add(b, () => b.position.copy(hands(rig).mid).add(new THREE.Vector3(0, 0, 0.04)))
    } else if (name === 'bench') {
      const o = motion.bench || {}
      const bench = new THREE.Group()
      const len = o.len ?? 1.15
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, len), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 }))
      top.position.y = 0.41
      top.castShadow = true
      top.receiveShadow = true
      bench.add(top)
      for (const z of [-len / 2 + 0.12, len / 2 - 0.12]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.37, 0.05), metal())
        leg.position.set(0, 0.185, z)
        leg.castShadow = true
        bench.add(leg)
      }
      bench.position.set(o.x ?? 0, 0, o.z ?? 0)
      bench.rotation.y = D(o.yaw ?? 0)
      add(bench, null)
    } else if (name === 'bar') {
      const bar = new THREE.Group()
      bar.add(cyl(0.02, 1.5, metal()))
      for (const s of [1, -1]) {
        const post = cyl(0.03, BAR_Y + 0.05, iron(), 'y')
        post.position.set(0.72 * s, -BAR_Y / 2 + 0.02, 0)
        bar.add(post)
      }
      add(bar, () => bar.position.set(0, BAR_Y, hands(rig).mid.z))
    } else if (name === 'rope') {
      const N = 48
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3))
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#0f172a' }))
      line.frustumCulled = false
      const a = new THREE.Vector3()
      const down = new THREE.Vector3()
      add(line, (phase) => {
        const h = hands(rig)
        const ang = phase * Math.PI * 2 + Math.PI
        down.set(0, -Math.cos(ang), Math.sin(ang))
        const R = Math.max(0.3, h.mid.y + 0.02)
        const pos = geo.attributes.position
        for (let i = 0; i < N; i++) {
          const s = i / (N - 1)
          a.lerpVectors(h.l, h.r, s).addScaledVector(down, Math.sin(Math.PI * s) * R)
          pos.setXYZ(i, a.x, Math.max(0.005, a.y), a.z)
        }
        pos.needsUpdate = true
      })
    } else if (name === 'gloves') {
      for (const side of ['L', 'R']) {
        rig.sides[side].fist.material = rig.mats.glove
        rig.sides[side].fist.scale.set(1.45, 1.55, 1.55)
      }
    }
  }
  return out
}

export const markerBounds = (rig) => {
  const box = new THREE.Box3()
  for (const o of rig.markers) box.expandByPoint(o.getWorldPosition(tmp))
  return box
}
