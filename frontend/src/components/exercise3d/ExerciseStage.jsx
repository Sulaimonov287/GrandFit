import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { MOTIONS } from './motions'
import { buildProps, buildRig, compile, markerBounds, sample, solve } from './rig'

const D = THREE.MathUtils.degToRad
const DEFAULT_VIEW = { yaw: 35, elev: 10, dist: 4.1, y: 0.9 }

function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose()
    const m = o.material
    if (Array.isArray(m)) m.forEach((x) => x.dispose())
    else m?.dispose()
  })
}

/** demo { id, props, arms } -> compiled motion */
function motionFor(demo) {
  const base = MOTIONS[demo.id]
  let keys = base.keys
  if (demo.arms) keys = keys.map((k) => ({ ...k, ...demo.arms }))
  return compile({ ...base, keys })
}

/**
 * Live 3D demo of one exercise. Drag to turn the character.
 * demo: result of findDemo(); look: 'alex' | 'mira'; speed: 0.5..2; playing: bool
 * freeze: fixed phase 0..1 (for screenshots); onRep(n): called after every full repetition.
 */
export default function ExerciseStage({ demo, look = 'alex', speed = 1, playing = true, freeze, onRep, className = '' }) {
  const box = useRef(null)
  const api = useRef(null)
  const live = useRef({ speed, playing, freeze, onRep })
  live.current = { speed, playing, freeze, onRep }

  // renderer, lights, floor, loop — once
  useEffect(() => {
    const el = box.current
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.domElement.style.touchAction = 'pan-y'
    renderer.domElement.className = 'block size-full cursor-grab active:cursor-grabbing'
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50)
    scene.add(new THREE.HemisphereLight('#ffffff', '#c7d2fe', 1.5))
    const sun = new THREE.DirectionalLight('#ffffff', 2.3)
    sun.position.set(2.2, 5, 3.2)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 14 })
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.02
    scene.add(sun, sun.target)
    const rim = new THREE.DirectionalLight('#a5b4fc', 0.9)
    rim.position.set(-3, 3, -3)
    scene.add(rim)

    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.3, 64), new THREE.MeshStandardMaterial({ color: '#eef2ff', roughness: 0.95 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.25, 2.3, 64), new THREE.MeshBasicMaterial({ color: '#c7d2fe' }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.002
    scene.add(ring)

    const st = { world: null, rig: null, motion: null, props: [], t: 0, reps: 0, drag: 0, target: new THREE.Vector3(0, 0.9, 0), view: DEFAULT_VIEW, pose: null }

    const resize = () => {
      const w = el.clientWidth || 1
      const h = el.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(el)

    // drag to rotate
    let down = null
    const onDown = (e) => {
      down = { x: e.clientX, drag: st.drag }
      renderer.domElement.setPointerCapture?.(e.pointerId)
    }
    const onMove = (e) => {
      if (down) st.drag = down.drag - (e.clientX - down.x) * 0.45
    }
    const onUp = () => (down = null)
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('pointerup', onUp)
    renderer.domElement.addEventListener('pointercancel', onUp)

    const placeCamera = () => {
      const v = st.view
      const yaw = D((v.yaw ?? 35) + st.drag)
      const elev = D(v.elev ?? 10)
      const dist = v.dist ?? 4.1
      const tgt = st.target
      camera.position.set(tgt.x + Math.sin(yaw) * Math.cos(elev) * dist, tgt.y + Math.sin(elev) * dist, tgt.z + Math.cos(yaw) * Math.cos(elev) * dist)
      camera.lookAt(tgt)
    }

    const frame = (phase) => {
      if (!st.rig) return
      sample(st.motion, phase, st.pose)
      solve(st.rig, st.motion, st.pose)
      for (const p of st.props) p.update?.(phase)
    }

    let last = performance.now()
    let raf = 0
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!visible || document.hidden || !st.rig) return
      const { speed: sp, playing: pl, freeze: fz, onRep: cb } = live.current
      let phase
      if (typeof fz === 'number') phase = fz
      else {
        if (pl) st.t += dt * sp
        const cycles = st.t / (st.motion.dur || 2)
        const reps = Math.floor(cycles)
        if (reps !== st.reps) {
          st.reps = reps
          cb?.(reps)
        }
        phase = cycles % 1
      }
      frame(phase)
      placeCamera()
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)

    api.current = {
      load(demo, lookName) {
        if (st.world) {
          scene.remove(st.world)
          disposeTree(st.world)
        }
        const world = new THREE.Group()
        const rig = buildRig(lookName)
        world.add(rig.root)
        scene.add(world)
        const motion = motionFor(demo)
        st.world = world
        st.rig = rig
        st.motion = motion
        st.pose = new Array(motion._keys[0].length)
        st.props = buildProps(demo.props, rig, world, motion)
        st.t = 0
        st.reps = 0
        st.drag = 0
        st.view = { ...DEFAULT_VIEW, ...motion.view }
        // aim at the middle of the body in its start pose
        frame(0)
        const b = markerBounds(rig)
        const c = b.getCenter(new THREE.Vector3())
        st.target.set(c.x, st.view.y, c.z)
        if (motion.mat) {
          const size = b.getSize(new THREE.Vector3())
          const along = size.z >= size.x
          const mat = new THREE.Mesh(
            new THREE.BoxGeometry(along ? 0.72 : size.x + 0.6, 0.012, along ? size.z + 0.6 : 0.72),
            new THREE.MeshStandardMaterial({ color: '#818cf8', roughness: 0.9 }),
          )
          mat.position.set(c.x, 0.006, c.z)
          mat.receiveShadow = true
          world.add(mat)
        }
        sun.target.position.copy(st.target).setY(0)
      },
      dispose() {
        cancelAnimationFrame(raf)
        ro.disconnect()
        io.disconnect()
        if (st.world) disposeTree(st.world)
        disposeTree(scene)
        renderer.dispose()
        renderer.forceContextLoss?.()
        renderer.domElement.remove()
      },
    }
    return () => api.current?.dispose()
  }, [])

  const key = demo ? `${demo.id}|${(demo.props || []).join(',')}|${JSON.stringify(demo.arms || {})}` : ''
  useEffect(() => {
    if (demo && api.current) api.current.load(demo, look)
  }, [key, look]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={className} />
}
