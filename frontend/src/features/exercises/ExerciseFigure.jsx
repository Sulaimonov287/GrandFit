import { useEffect, useRef, useState } from 'react'
import { COLORS, shapesAt, viewBoxOf } from './draw'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Our own animated illustration of an exercise. Plays only while on screen (a grid of 40 cards stays light),
 * `speed` 0 freezes it, `t` shows a fixed moment.
 */
export function ExerciseFigure({ ex, className, playing = true, speed = 1, t: fixedT, floor = true }) {
  const ref = useRef(null)
  const [t, setT] = useState(fixedT ?? 0)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) return setVisible(true)
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '80px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const animate = playing && fixedT === undefined && visible && speed > 0 && !reducedMotion()
  useEffect(() => {
    if (!animate) return
    let raf
    let last = performance.now()
    const tick = (now) => {
      setT((v) => v + ((now - last) / 1000) * speed)
      last = now
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [animate, speed])

  if (!ex) return <div ref={ref} className={className} />
  // reduced motion: the most telling moment (the second keyframe) instead of the loop
  const time = fixedT ?? (reducedMotion() ? (ex.tempo ?? 0.9) + 0.25 : t)
  const vb = viewBoxOf(ex)
  return (
    <svg ref={ref} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className={className} role="img" aria-label={ex.name}>
      {floor && <line x1={vb.x} y1={0.012} x2={vb.x + vb.w} y2={0.012} stroke={COLORS.floor} strokeWidth={0.024} />}
      {shapesAt(ex, time).map((s, i) => {
        if (s.kind === 'limb' || s.kind === 'line' || s.kind === 'bar')
          return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.color} strokeWidth={s.kind === 'bar' ? 0.035 : s.w} strokeLinecap="round" />
        if (s.kind === 'head' || s.kind === 'disc') return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.color} />
        if (s.kind === 'rect') return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={0.02} fill={s.color} />
        return null
      })}
    </svg>
  )
}
