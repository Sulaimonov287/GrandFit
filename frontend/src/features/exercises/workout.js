/*
 * Workout timeline: exercises × sets become a flat list of timed steps the player walks through.
 *   prep — get ready / next exercise (the pause between exercises)
 *   work — one set: counts down its time; a reps set gets an estimated time (TEMPO seconds per rep)
 *   rest — between sets of the same exercise
 */
import { EXERCISE_BY_ID, PROGRAM_BY_ID, matchExercise, parseReps } from './library'

export const TEMPO = 3 // seconds per repetition for reps sets
export const FIRST_PREP = 10

/** item: { ex (library entry or null), name, dose: {sets, reps|time}, rest } */
export function buildSteps(items, { pause = 20 } = {}) {
  const steps = []
  items.forEach((it, i) => {
    const sets = Math.max(1, it.dose?.sets || 1)
    steps.push({ kind: 'prep', item: i, duration: i === 0 ? FIRST_PREP : pause })
    for (let s = 1; s <= sets; s++) {
      const time = it.dose?.time || Math.max(10, (it.dose?.reps || 10) * TEMPO)
      steps.push({ kind: 'work', item: i, set: s, sets, duration: time, reps: it.dose?.time ? null : it.dose?.reps || 10 })
      if (s < sets && it.rest > 0) steps.push({ kind: 'rest', item: i, set: s, sets, duration: it.rest })
    }
  })
  return steps
}

export const totalSeconds = (steps) => steps.reduce((t, s) => t + s.duration, 0)

export function fromProgram(id) {
  const p = PROGRAM_BY_ID[id]
  if (!p) return null
  const items = p.steps.map((st) => {
    const ex = EXERCISE_BY_ID[st.id]
    return { ex, name: ex.name, dose: st.dose || ex.dose, rest: st.rest ?? ex.rest }
  })
  return { title: p.title, items, pause: p.pause }
}

export function fromExercise(id) {
  const ex = EXERCISE_BY_ID[id]
  if (!ex) return null
  return { title: ex.name, items: [{ ex, name: ex.name, dose: ex.dose, rest: ex.rest }], pause: 10 }
}

/** A day of a trainer's plan: free-text exercises matched to the library where possible. */
export function fromPlanDay(plan, weekday) {
  const day = plan?.days?.find((d) => d.weekday === Number(weekday))
  if (!day) return null
  const items = day.exercises
    .filter((e) => e.name)
    .map((e) => {
      const ex = matchExercise(e.name)
      const parsed = parseReps(e.reps)
      const dose = { sets: e.sets || ex?.dose.sets || 1, ...(parsed || (ex ? { reps: ex.dose.reps, time: ex.dose.time } : { reps: 10 })) }
      return { ex, name: e.name, dose, rest: e.rest_sec ?? ex?.rest ?? 60, weight: e.weight, notes: e.notes }
    })
  return { title: day.title || plan.title, items, pause: 20 }
}

export const clock = (sec) => {
  const s = Math.max(0, Math.ceil(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
