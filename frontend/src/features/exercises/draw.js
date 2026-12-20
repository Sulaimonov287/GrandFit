/*
 * Turns placed joints into flat drawing primitives (side or front view). Used by <ExerciseFigure> and by
 * the pose gallery script, so the picture in the app and the one we check are the same.
 */
import { RADIUS, SEGMENTS, jointsAt } from './skeleton'

export const COLORS = {
  body: '#1e293b',
  bodyFar: '#94a3b8',
  focus: '#6366f1',
  focusFar: '#a5b4fc',
  gear: '#0f172a',
  gearSoft: '#cbd5e1',
  floor: '#e2e8f0',
}

/** Which body parts light up for a muscle group. */
const FOCUS = {
  legs: ['thigh', 'shin'],
  glutes: ['thigh'],
  chest: ['torso', 'upperArm'],
  back: ['torso'],
  shoulders: ['upperArm'],
  arms: ['upperArm', 'forearm'],
  core: ['torso'],
  cardio: [],
  box: ['forearm', 'upperArm'],
  stretch: [],
}

export const focusOf = (ex) => ex.focus || FOCUS[ex.muscle] || []

// projected point: [screen x, screen y (down), depth (bigger = nearer the viewer)]
// view: 'side' | 'front' | a number — the camera turned that many degrees from the side (three-quarter view)
const project = (p, view) => {
  if (view === 'front') return [p[0], -p[1], p[2]]
  if (typeof view === 'number') {
    const a = (view * Math.PI) / 180
    return [p[2] * Math.cos(a) + p[0] * Math.sin(a), -p[1], p[0] * Math.cos(a) - p[2] * Math.sin(a)]
  }
  return [p[2], -p[1], p[0]]
}

const SAMPLES = 24
const boxCache = new WeakMap()

/** Bounding box over the whole movement, so the figure never jumps or gets cut off. */
export function viewBoxOf(ex) {
  if (boxCache.has(ex)) return boxCache.get(ex)
  const view = ex.view || 'side'
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  const cycle = cycleLength(ex)
  for (let i = 0; i < SAMPLES; i++) {
    const j = jointsAt(ex, (cycle * i) / SAMPLES)
    for (const p of Object.values(j)) {
      const [x, y] = project(p, view)
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  }
  for (const g of gearShapes(ex, jointsAt(ex, 0), view)) {
    if (g.x1 !== undefined) {
      x0 = Math.min(x0, g.x1, g.x2)
      x1 = Math.max(x1, g.x1, g.x2)
      y0 = Math.min(y0, g.y1, g.y2)
    }
  }
  // square box: the floor at the bottom, room for the head on top
  const pad = 0.2
  const bottom = 0.1
  const size = Math.max(x1 - x0 + pad * 2, bottom - (y0 - pad), 1.1)
  const box = { x: (x0 + x1) / 2 - size / 2, y: bottom - size, w: size, h: size }
  boxCache.set(ex, box)
  return box
}

export function cycleLength(ex) {
  const move = ex.tempo ?? 0.9
  if (ex.frames.length === 1) return Math.PI
  return ex.frames.reduce((t, f) => t + (f.hold ?? 0.25) + move, 0)
}

function gearShapes(ex, j, view) {
  const out = []
  const P = (k) => project(j[k], view)
  const gear = ex.gear || []
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  if (gear.includes('dumbbell')) {
    for (const s of ['L', 'R']) {
      const [x, y, d] = P('hand' + s)
      if (view === 'front') out.push({ kind: 'bar', x1: x - 0.07, y1: y, x2: x + 0.07, y2: y, w: 0.035, d, plates: true })
      else out.push({ kind: 'disc', cx: x, cy: y, r: 0.065, d })
    }
  }
  if (gear.includes('barbell')) {
    // on the back for squats (barAt: 'neck'), otherwise in the hands
    const [x, y, d] = ex.barAt === 'neck' ? project(add(j.neck, [0, -0.02, -0.07]), view) : mid(P('handL'), P('handR'))
    if (view === 'front') out.push({ kind: 'bar', x1: x - 0.6, y1: y, x2: x + 0.6, y2: y, w: 0.03, d: 9, plates: true, wide: true })
    else out.push({ kind: 'disc', cx: x, cy: y, r: 0.2, d: 9, plate: true })
  }
  return out
}

/** Static scenery that does not move with the figure (bar, bench, wall). */
function sceneShapes(ex, view) {
  const out = []
  const gear = ex.gear || []
  const j0 = jointsAt(ex, 0)
  if (gear.includes('pullbar')) {
    const [x, y] = project(j0.handL, view)
    out.push({ kind: 'line', x1: x - 0.5, y1: y - 0.02, x2: x + 0.5, y2: y - 0.02, w: 0.04, color: COLORS.gear })
  }
  if (gear.includes('bench')) {
    const anchor = ex.benchAt ? j0[ex.benchAt] : j0.pelvis
    const [x] = project(anchor, view)
    const top = -(ex.benchHeight ?? 0.42)
    const len = ex.benchLength ?? 0.5
    const x1 = x - len / 2 + (ex.benchShift ?? 0)
    out.push({ kind: 'rect', x: x1, y: top, w: len, h: 0.06, color: COLORS.gearSoft })
    out.push({ kind: 'line', x1: x1 + 0.05, y1: top, x2: x1 + 0.05, y2: 0, w: 0.035, color: COLORS.gearSoft })
    out.push({ kind: 'line', x1: x1 + len - 0.05, y1: top, x2: x1 + len - 0.05, y2: 0, w: 0.035, color: COLORS.gearSoft })
  }
  if (gear.includes('wall')) {
    const [x] = project(j0.pelvis, view)
    out.push({ kind: 'line', x1: x - 0.12, y1: -2.1, x2: x - 0.12, y2: 0, w: 0.05, color: COLORS.gearSoft })
  }
  return out
}

/** Everything to draw at time t, far-to-near. */
export function shapesAt(ex, t) {
  const view = ex.view || 'side'
  const j = jointsAt(ex, t)
  const focus = new Set(focusOf(ex))
  const P = (k) => project(j[k], view)
  const items = []
  for (const [a, b, kind, side] of SEGMENTS) {
    const pa = P(a)
    const pb = P(b)
    const depth = (pa[2] + pb[2]) / 2
    items.push({ kind: 'limb', part: kind, side, x1: pa[0], y1: pa[1], x2: pb[0], y2: pb[1], w: RADIUS[kind] * 2, d: depth })
  }
  const [hx, hy, hd] = P('head')
  items.push({ kind: 'head', cx: hx, cy: hy, r: RADIUS.head, d: hd })
  items.push(...gearShapes(ex, j, view))
  items.sort((p, q) => p.d - q.d)

  // near / far side decides the shade; the torso and head are always «near»
  const depths = items.filter((i) => i.kind === 'limb' && i.side).map((i) => i.d)
  const mid = depths.length ? (Math.min(...depths) + Math.max(...depths)) / 2 : 0
  for (const it of items) {
    if (it.kind === 'limb') {
      const far = it.side && it.d < mid - 0.02
      const lit = focus.has(it.part)
      it.color = lit ? (far ? COLORS.focusFar : COLORS.focus) : far ? COLORS.bodyFar : COLORS.body
    } else if (it.kind === 'head') it.color = COLORS.body
    else it.color = COLORS.gear
  }
  return [...sceneShapes(ex, view), ...items]
}

/** Shapes → SVG markup string (gallery script, static previews). */
export function svgMarkup(ex, t, { size = 160, bg = 'transparent' } = {}) {
  const vb = viewBoxOf(ex)
  const body = shapesAt(ex, t)
    .map((s) => {
      if (s.kind === 'limb' || s.kind === 'line')
        return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="${s.color}" stroke-width="${s.w}" stroke-linecap="round"/>`
      if (s.kind === 'head') return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${s.color}"/>`
      if (s.kind === 'disc') return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="${s.color}"/>`
      if (s.kind === 'rect') return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="0.02" fill="${s.color}"/>`
      if (s.kind === 'bar') return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="${s.color}" stroke-width="${s.wide ? 0.03 : 0.035}" stroke-linecap="round"/>`
      return ''
    })
    .join('')
  const floor = `<line x1="${vb.x}" y1="0.012" x2="${vb.x + vb.w}" y2="0.012" stroke="${COLORS.floor}" stroke-width="0.024"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" style="background:${bg}">${floor}${body}</svg>`
}
