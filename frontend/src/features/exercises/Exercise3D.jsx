import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { COLORS, focusOf } from './draw'
import { RADIUS, SEGMENTS, jointsAt } from './skeleton'

/**
 * 3D model of the exercise: the same skeleton as the drawing, built from capsules.
 * Drag to turn it around, pinch / wheel to zoom; it slowly turns by itself until touched.
 * Loaded lazily (three.js is big), so it costs nothing until someone opens the 3D view.
 */
export default function Exercise3D({ ex, className, speed = 1 }) {
  const host = useRef(null)
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    const el = host.current
    if (!el || !ex) return
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50)
    const startYaw = ex.view === 'front' ? 0 : ex.view === undefined || ex.view === 'side' ? Math.PI / 2.6 : Math.PI / 3
    camera.position.set(Math.sin(startYaw) * 4.2, 1.6, Math.cos(startYaw) * 4.2)

    scene.add(new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(2, 4, 3)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 })
    scene.add(sun)

    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.58, 1.62, 64), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.001
    scene.add(ring)

    const focus = new Set(focusOf(ex))
    const mat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.05 })
    const bodyMat = mat(COLORS.body)
    const focusMat = mat(COLORS.focus)
    const figure = new THREE.Group()
    scene.add(figure)

    // one unit-length capsule per segment, stretched and turned every frame
    const parts = SEGMENTS.map(([a, b, kind]) => {
      const r = RADIUS[kind] * (kind === 'torso' && a === 'pelvis' ? 1.5 : 1)
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 6, 12), focus.has(kind) ? focusMat : bodyMat)
      mesh.castShadow = true
      figure.add(mesh)
      return { a, b, r, mesh }
    })
    const head = new THREE.Mesh(new THREE.SphereGeometry(RADIUS.head, 24, 16), bodyMat)
    head.castShadow = true
    figure.add(head)

    // equipment: plates / dumbbells follow the hands, bench and bar stand still
    const gear = ex.gear || []
    const gearMat = mat(COLORS.gear)
    const dumbbells = gear.includes('dumbbell')
      ? ['L', 'R'].map(() => {
          const g = new THREE.Group()
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), gearMat)
          bar.rotation.z = Math.PI / 2
          g.add(bar)
          for (const x of [-0.09, 0.09]) {
            const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), gearMat)
            plate.rotation.z = Math.PI / 2
            plate.position.x = x
            g.add(plate)
          }
          figure.add(g)
          return g
        })
      : []
    let barbell = null
    if (gear.includes('barbell')) {
      barbell = new THREE.Group()
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.6, 8), gearMat)
      bar.rotation.z = Math.PI / 2
      barbell.add(bar)
      for (const x of [-0.65, 0.65]) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 24), gearMat)
        plate.rotation.z = Math.PI / 2
        plate.position.x = x
        plate.castShadow = true
        barbell.add(plate)
      }
      figure.add(barbell)
    }
    const j0 = jointsAt(ex, 0)
    if (gear.includes('bench')) {
      const at = j0[ex.benchAt || 'pelvis']
      const len = ex.benchLength ?? 0.5
      const h = ex.benchHeight ?? 0.42
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, len), mat(COLORS.gearSoft))
      bench.position.set(0, h - 0.03, at[2] + (ex.benchShift ?? 0))
      bench.castShadow = true
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, h - 0.06, 0.05), mat(COLORS.gearSoft))
      for (const dz of [-len / 2 + 0.06, len / 2 - 0.06]) {
        const l = legs.clone()
        l.position.set(0, (h - 0.06) / 2, at[2] + (ex.benchShift ?? 0) + dz)
        scene.add(l)
      }
      scene.add(bench)
    }
    if (gear.includes('pullbar')) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 12), gearMat)
      bar.rotation.z = Math.PI / 2
      bar.position.set(0, (j0.handL[1] + j0.handR[1]) / 2 + 0.03, j0.handL[2])
      scene.add(bar)
    }
    if (gear.includes('wall')) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.05), mat('#e2e8f0'))
      wall.position.set(0, 1.1, j0.pelvis[2] - 0.15)
      scene.add(wall)
    }

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0.75, 0)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 2.2
    controls.maxDistance = 7
    controls.maxPolarAngle = Math.PI / 2.05
    controls.autoRotate = true
    controls.autoRotateSpeed = 0.8
    controls.addEventListener('start', () => (controls.autoRotate = false))

    // frame the whole movement once
    const box = new THREE.Box3()
    for (let i = 0; i < 16; i++) for (const p of Object.values(jointsAt(ex, i * 0.4))) box.expandByPoint(new THREE.Vector3(...p))
    const centre = box.getCenter(new THREE.Vector3())
    controls.target.set(0, Math.max(centre.y, 0.45), centre.z)

    const resize = () => {
      const w = el.clientWidth || 300
      const h = el.clientHeight || 300
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)

    const up = new THREE.Vector3(0, 1, 0)
    const va = new THREE.Vector3()
    const vb = new THREE.Vector3()
    let t = 0
    let last = performance.now()
    let raf
    const frame = (now) => {
      t += ((now - last) / 1000) * speedRef.current
      last = now
      const j = jointsAt(ex, t)
      // the skeleton is right-handed with y up, like three.js: joints go in as they are
      const P = (k) => j[k]
      for (const { a, b, mesh } of parts) {
        va.set(...P(a))
        vb.set(...P(b))
        const len = va.distanceTo(vb)
        mesh.position.copy(va).add(vb).multiplyScalar(0.5)
        mesh.scale.set(1, Math.max(len, 0.001), 1)
        mesh.quaternion.setFromUnitVectors(up, vb.clone().sub(va).normalize())
      }
      head.position.set(...P('head'))
      dumbbells.forEach((g, i) => g.position.set(...P(i ? 'handR' : 'handL')))
      if (barbell) {
        if (ex.barAt === 'neck') barbell.position.set(j.neck[0], j.neck[1] - 0.02, j.neck[2] - 0.07)
        else barbell.position.set((j.handL[0] + j.handR[0]) / 2, (j.handL[1] + j.handR[1]) / 2, (j.handL[2] + j.handR[2]) / 2)
      }
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose?.()
      })
      renderer.dispose()
      el.removeChild(renderer.domElement)
    }
  }, [ex])

  return <div ref={host} className={className} style={{ touchAction: 'none' }} />
}
