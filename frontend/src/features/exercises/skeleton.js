/*
 * A tiny 3D stick-figure skeleton shared by the 2D illustration (SVG) and the 3D model (three.js).
 *
 * A pose is a handful of joint angles in degrees (all optional, 0 = standing straight, arms down):
 *   pitch  — whole body leans forward (+) / backward (−): 90 = lying face down, −90 = on the back
 *   roll   — whole body tips to its right side (+), for side planks
 *   bend   — torso folds forward from the hips (+) / arches back (−)
 *   twist  — torso turns to the left (+) around its own axis (punches, russian twist)
 *   arms / legs        — [flex, abd, elbow|knee] for both sides
 *   armL / armR / legL / legR — the same for one side (overrides arms / legs)
 *       flex  forward (+) / back (−): 90 = straight ahead, 180 = overhead
 *       abd   out to the side: 90 = horizontal
 *       elbow bends the forearm forward; knee bends the shin back
 *       arm 4th value: rot — turns the upper arm around its own axis (forearm up for presses)
 *   ankle  — points the feet down (calf raises, jumps)
 *   lift   — extra height above the floor (jumps)
 *   toes   — stand on the toes (push-ups, planks): feet follow the shin instead of lying flat
 * The figure is put on the floor automatically and kept still at its feet (anchor 'hands' / 'pelvis';
 * 'hang' keeps the hands on a bar above the floor instead).
 */

const L = {
  hip: 0.1, // half of pelvis width
  torso: 0.52,
  neck: 0.1,
  head: 0.11, // radius
  shoulder: 0.18, // half of shoulder width
  upperArm: 0.29,
  forearm: 0.27,
  thigh: 0.44,
  shin: 0.43,
  foot: 0.14,
}

export const RADIUS = { head: L.head, torso: 0.085, upperArm: 0.045, forearm: 0.038, thigh: 0.065, shin: 0.05, foot: 0.03 }

// ---------------------------------------------------------------- 3x3 rotation matrices
const deg = Math.PI / 180
const rx = (a) => {
  const c = Math.cos(a * deg)
  const s = Math.sin(a * deg)
  return [1, 0, 0, 0, c, -s, 0, s, c]
}
const ry = (a) => {
  const c = Math.cos(a * deg)
  const s = Math.sin(a * deg)
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
const rz = (a) => {
  const c = Math.cos(a * deg)
  const s = Math.sin(a * deg)
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}
const mul = (a, b) => {
  const r = new Array(9)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return r
}
const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

// ---------------------------------------------------------------- pose helpers
const limb = (pose, side, kind) => {
  const own = pose[kind + side]
  const both = pose[kind === 'arm' ? 'arms' : 'legs']
  const v = own || both || [0, kind === 'arm' ? 8 : 4, kind === 'arm' ? 8 : 0]
  return [v[0] || 0, v[1] || 0, v[2] || 0, v[3] || 0]
}

/** Fill every angle so two poses can be blended. */
export function normalize(pose) {
  const out = { pitch: pose.pitch || 0, roll: pose.roll || 0, bend: pose.bend || 0, twist: pose.twist || 0, lift: pose.lift || 0, ankle: pose.ankle || 0, toes: !!pose.toes }
  for (const side of ['L', 'R']) {
    out['arm' + side] = limb(pose, side, 'arm')
    out['leg' + side] = limb(pose, side, 'leg')
  }
  return out
}

export function blend(a, b, t) {
  const k = (x, y) => x + (y - x) * t
  const out = { pitch: k(a.pitch, b.pitch), roll: k(a.roll, b.roll), bend: k(a.bend, b.bend), twist: k(a.twist, b.twist), lift: k(a.lift, b.lift), ankle: k(a.ankle, b.ankle), toes: t < 0.5 ? a.toes : b.toes }
  for (const key of ['armL', 'armR', 'legL', 'legR']) out[key] = a[key].map((v, i) => k(v, b[key][i]))
  return out
}

/**
 * Forward kinematics: joint positions in metres. x — figure's left (+), y — up, z — forward.
 * Returns { joints, segments } where segments are [from, to, kind].
 */
export function solve(rawPose) {
  const p = rawPose.armL ? rawPose : normalize(rawPose)
  const body = mul(rz(p.roll), rx(p.pitch))
  const pelvis = [0, 0, 0]
  const torsoM = mul(body, mul(rx(p.bend), ry(p.twist)))
  const neck = add(pelvis, apply(torsoM, [0, L.torso, 0]))
  const head = add(neck, apply(torsoM, [0, L.neck + L.head, 0]))
  const j = { pelvis, neck, head }

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    // arm: shoulder frame = torso · abduct · flex; the forearm bends forward from the upper arm
    const [af, aa, ae, ar] = p['arm' + side]
    const shoulder = add(neck, apply(torsoM, [s * L.shoulder, -0.03, 0]))
    const armM = mul(torsoM, mul(mul(rz(s * aa), rx(-af)), ry(s * ar)))
    const elbow = add(shoulder, apply(armM, [0, -L.upperArm, 0]))
    const foreM = mul(armM, rx(-ae))
    const hand = add(elbow, apply(foreM, [0, -L.forearm, 0]))
    // leg: hip frame = body · abduct · flex; the shin bends back from the thigh
    const [lf, la, lk] = p['leg' + side]
    const hip = add(pelvis, apply(body, [s * L.hip, 0, 0]))
    const legM = mul(body, mul(rz(s * la), rx(-lf)))
    const knee = add(hip, apply(legM, [0, -L.thigh, 0]))
    const shinM = mul(legM, rx(lk))
    const ankle = add(knee, apply(shinM, [0, -L.shin, 0]))
    // feet lie flat on the floor when standing, otherwise follow the shin (on the toes)
    const upright = Math.abs(p.pitch) < 35 && Math.abs(p.roll) < 35
    const footDir = !p.toes && upright ? apply(rx(p.ankle), [0, 0, L.foot]) : apply(mul(shinM, rx(p.ankle)), [0, 0, L.foot])
    const toe = add(ankle, footDir)
    Object.assign(j, { ['shoulder' + side]: shoulder, ['elbow' + side]: elbow, ['hand' + side]: hand, ['hip' + side]: hip, ['knee' + side]: knee, ['ankle' + side]: ankle, ['toe' + side]: toe })
  }
  return j
}

export const SEGMENTS = [
  ['pelvis', 'neck', 'torso'],
  ['hipL', 'hipR', 'torso'],
  ['shoulderL', 'shoulderR', 'torso'],
  ['shoulderL', 'elbowL', 'upperArm', 'L'],
  ['elbowL', 'handL', 'forearm', 'L'],
  ['shoulderR', 'elbowR', 'upperArm', 'R'],
  ['elbowR', 'handR', 'forearm', 'R'],
  ['hipL', 'kneeL', 'thigh', 'L'],
  ['kneeL', 'ankleL', 'shin', 'L'],
  ['ankleL', 'toeL', 'foot', 'L'],
  ['hipR', 'kneeR', 'thigh', 'R'],
  ['kneeR', 'ankleR', 'shin', 'R'],
  ['ankleR', 'toeR', 'foot', 'R'],
]

const JOINT_RADIUS = {
  head: L.head, neck: RADIUS.torso, pelvis: RADIUS.torso, shoulderL: RADIUS.upperArm, shoulderR: RADIUS.upperArm,
  elbowL: RADIUS.upperArm, elbowR: RADIUS.upperArm, handL: RADIUS.forearm, handR: RADIUS.forearm,
  hipL: RADIUS.thigh, hipR: RADIUS.thigh, kneeL: RADIUS.shin, kneeR: RADIUS.shin, ankleL: RADIUS.foot, ankleR: RADIUS.foot, toeL: RADIUS.foot, toeR: RADIUS.foot,
}

const HANG_HEIGHT = 2.3

/** Puts the figure on the floor (y = 0) and pins it horizontally at its anchor (feet by default). */
export function place(joints, { anchor = 'feet', lift = 0, hangHeight = HANG_HEIGHT } = {}) {
  let minY = Infinity
  for (const [k, v] of Object.entries(joints)) minY = Math.min(minY, v[1] - (JOINT_RADIUS[k] || 0.03))
  if (anchor === 'hang') minY = (joints.handL[1] + joints.handR[1]) / 2 - hangHeight // hands stay on the bar
  const pin = anchor === 'hands' || anchor === 'hang' ? ['handL', 'handR'] : anchor === 'pelvis' ? ['pelvis', 'pelvis'] : ['ankleL', 'ankleR']
  const ax = (joints[pin[0]][0] + joints[pin[1]][0]) / 2
  const az = (joints[pin[0]][2] + joints[pin[1]][2]) / 2
  const out = {}
  for (const [k, v] of Object.entries(joints)) out[k] = [v[0] - ax, v[1] - minY + lift, v[2] - az]
  return out
}

const ease = (t) => 0.5 - Math.cos(Math.PI * t) / 2

/**
 * Pose of an exercise at time `t` seconds. Keyframes loop: A → B → (C …) → back to A.
 * Each frame may carry `hold` (seconds to stay) — a plank is one frame with a slow «breath».
 */
export function poseAt(ex, t) {
  const frames = ex.frames.map((f) => ({ ...normalize(f), hold: f.hold ?? 0.25 }))
  const move = ex.tempo ?? 0.9 // seconds from one frame to the next
  if (frames.length === 1) {
    const breathe = Math.sin(t * 2) * 1.5
    const f = frames[0]
    return { ...f, bend: f.bend + breathe * 0.4 }
  }
  const legs = frames.map((f) => f.hold + move)
  const total = legs.reduce((a, b) => a + b, 0)
  let r = ((t % total) + total) % total
  for (let i = 0; i < frames.length; i++) {
    if (r < frames[i].hold) return frames[i]
    r -= frames[i].hold
    if (r < move) return blend(frames[i], frames[(i + 1) % frames.length], ease(r / move))
    r -= move
  }
  return frames[0]
}

/** Placed joints of an exercise at time t. */
export function jointsAt(ex, t) {
  const pose = poseAt(ex, t)
  return place(solve(pose), { anchor: ex.anchor, lift: pose.lift, hangHeight: ex.hangHeight })
}
