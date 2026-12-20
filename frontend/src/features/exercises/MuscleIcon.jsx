import clsx from 'clsx'
import { Activity, Dumbbell, Flame, Footprints, Hand, HeartPulse, PersonStanding, Shield, Target, Wind, Zap } from 'lucide-react'

/** A plain coloured tile for a muscle group: shows what an exercise works without any drawing. */
export const MUSCLE_STYLE = {
  all: { icon: Activity, color: ['#6366f1', '#8b5cf6'] },
  legs: { icon: Footprints, color: ['#0ea5e9', '#2563eb'] },
  glutes: { icon: Flame, color: ['#ec4899', '#db2777'] },
  chest: { icon: Shield, color: ['#f97316', '#ea580c'] },
  back: { icon: PersonStanding, color: ['#14b8a6', '#0d9488'] },
  shoulders: { icon: Zap, color: ['#a855f7', '#7c3aed'] },
  arms: { icon: Dumbbell, color: ['#64748b', '#334155'] },
  core: { icon: Target, color: ['#6366f1', '#4f46e5'] },
  cardio: { icon: HeartPulse, color: ['#ef4444', '#dc2626'] },
  box: { icon: Hand, color: ['#b91c1c', '#7f1d1d'] },
  stretch: { icon: Wind, color: ['#22c55e', '#16a34a'] },
}

export function MuscleIcon({ muscle, className, iconClassName }) {
  const style = MUSCLE_STYLE[muscle] || MUSCLE_STYLE.all
  const Icon = style.icon
  return (
    <span className={clsx('flex items-center justify-center text-white', className)} style={{ background: `linear-gradient(135deg, ${style.color[0]}, ${style.color[1]})` }}>
      <Icon className={iconClassName || 'size-1/2'} strokeWidth={2} />
    </span>
  )
}
