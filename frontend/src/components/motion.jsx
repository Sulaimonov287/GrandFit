/**
 * Motion primitives — one place for timing & easing so the whole app moves consistently.
 * Respects `prefers-reduced-motion` via <MotionConfig reducedMotion="user"> in main.jsx.
 */
import { animate, motion, useInView, useMotionValue, useTransform } from 'motion/react'
import { useEffect, useRef } from 'react'

export const EASE_OUT = [0.16, 1, 0.3, 1] // expo-out: fast start, soft landing
export const SPRING = { type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }
export const SPRING_SOFT = { type: 'spring', stiffness: 260, damping: 28 }

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_OUT } },
}

/** Page enter/exit transition (used by AppLayout around <Outlet/>). */
export function PageTransition({ children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -6, filter: 'blur(2px)', transition: { duration: 0.15 } }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  )
}

/** Container that reveals its <StaggerItem> children one after another. */
export function Stagger({ children, className, delay = 0, step = 0.05, as = 'div' }) {
  const Comp = motion[as]
  return (
    <Comp
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: step, delayChildren: delay } } }}
    >
      {children}
    </Comp>
  )
}

export function StaggerItem({ children, className, as = 'div', ...props }) {
  const Comp = motion[as]
  return (
    <Comp className={className} variants={fadeUp} {...props}>
      {children}
    </Comp>
  )
}

export function FadeIn({ children, className, delay = 0, y = 12 }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  )
}

/** Card that lifts on hover and presses on tap. */
export function HoverLift({ children, className, onClick, as = 'div', ...props }) {
  const Comp = motion[as]
  return (
    <Comp
      className={className}
      onClick={onClick}
      whileHover={{ y: -3, transition: SPRING }}
      whileTap={{ scale: 0.985 }}
      variants={fadeUp}
      {...props}
    >
      {children}
    </Comp>
  )
}

/** Counts up to `value` when scrolled into view. `format` renders the number (money, percent...). */
export function AnimatedNumber({ value, format = (v) => Math.round(v).toLocaleString(document.documentElement.lang === 'en' ? 'en-US' : 'ru-RU'), duration = 1.1 }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true })
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => format(v))

  useEffect(() => {
    if (!inView) return undefined
    const controls = animate(mv, Number(value) || 0, { duration, ease: EASE_OUT })
    return () => controls.stop()
  }, [inView, value, duration, mv])

  return <motion.span ref={ref}>{text}</motion.span>
}

/** Circular progress ring (water, macros, goals). */
export function ProgressRing({ value, max, size = 64, stroke = 6, color = '#6366f1', children }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, (value || 0) / (max || 1)))
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(148,163,184,0.2)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 1, ease: EASE_OUT }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  )
}
