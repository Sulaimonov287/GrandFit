import clsx from 'clsx'
import { Box, Check, ChevronLeft, ChevronRight, Pause, Play, Plus, RotateCcw, SkipForward, Timer, Trophy, Volume2, VolumeX, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { Spinner } from '@/components/ui'
import { ExerciseFigure } from '@/features/exercises/ExerciseFigure'
import { doseLabel } from '@/features/exercises/library'
import { beep, go, keepAwake, ring, setMuted, speak, stopSpeech, unlockSound } from '@/features/exercises/sound'
import { buildSteps, clock, fromExercise, fromPlanDay, fromProgram, totalSeconds } from '@/features/exercises/workout'
import { pluralize } from '@/lib/format'

const Exercise3D = lazy(() => import('@/features/exercises/Exercise3D'))

const PHRASE_NEXT = 'Подход закончен, начинается новое упражнение!'

function useWorkout() {
  const [params] = useSearchParams()
  const planId = params.get('plan')
  const { data: plan, isLoading } = useApi('plans', planId ? `/plans/training/${planId}` : null)
  return useMemo(() => {
    if (params.get('program')) return { workout: fromProgram(params.get('program')) }
    if (params.get('ex')) return { workout: fromExercise(params.get('ex')) }
    if (planId) return { workout: plan ? fromPlanDay(plan, params.get('day')) : null, loading: isLoading }
    return { workout: null }
  }, [params, planId, plan, isLoading])
}

/** Figure of an exercise, or a calm placeholder for a plan exercise we have no drawing for. */
function Visual({ item, mode, className }) {
  if (!item.ex)
    return (
      <div className={clsx('flex items-center justify-center', className)}>
        <Timer className="size-16 text-slate-300" />
      </div>
    )
  if (mode === '3d')
    return (
      <Suspense fallback={<div className={clsx('flex items-center justify-center', className)}><Spinner /></div>}>
        <Exercise3D ex={item.ex} className={className} />
      </Suspense>
    )
  return <ExerciseFigure ex={item.ex} className={className} />
}

export default function Workout() {
  const navigate = useNavigate()
  const { workout, loading } = useWorkout()
  if (loading) return <Spinner />
  if (!workout || !workout.items.length)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-lg font-semibold text-slate-800">Тренировка не найдена</p>
        <button onClick={() => navigate('/exercises')} className="mt-4 cursor-pointer font-semibold text-brand-600">
          К упражнениям
        </button>
      </div>
    )
  return <Player workout={workout} onClose={() => navigate(-1)} />
}

function Player({ workout, onClose }) {
  const steps = useMemo(() => buildSteps(workout.items, { pause: workout.pause }), [workout])
  const [phase, setPhase] = useState('intro') // intro | run | done
  const [index, setIndex] = useState(0)
  const [left, setLeft] = useState(steps[0].duration)
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [sound, setSound] = useState(true)
  const [mode, setMode] = useState('2d')

  const step = steps[index]
  const item = workout.items[step.item]

  // ------------------------------------------------ announcements when a step begins
  const announce = useCallback(
    (i) => {
      const s = steps[i]
      const it = workout.items[s.item]
      if (s.kind === 'prep') {
        if (i === 0) speak(`Приготовьтесь. ${it.name}`)
        else speak(`${PHRASE_NEXT} ${it.name}`)
      } else if (s.kind === 'work') {
        go()
        const what = s.reps ? `${s.reps} ${pluralize(s.reps, ['повтор', 'повтора', 'повторов'])}` : ''
        speak(s.sets > 1 ? `Подход ${s.set} из ${s.sets}. ${what}` : `${it.name}. ${what}`)
      } else if (s.kind === 'rest') speak('Отдых')
    },
    [steps, workout],
  )

  const goTo = useCallback(
    (i, { silent = false } = {}) => {
      if (i >= steps.length) {
        ring()
        speak('Тренировка завершена! Отличная работа!')
        setRunning(false)
        setPhase('done')
        return
      }
      const target = Math.max(0, i)
      setIndex(target)
      setLeft(steps[target].duration)
      if (!silent) announce(target)
    },
    [steps, announce],
  )

  // ------------------------------------------------ the clock (wall time, so a busy phone does not slow it)
  const leftRef = useRef(left)
  leftRef.current = left
  useEffect(() => {
    if (!running || phase !== 'run') return
    let last = performance.now()
    const id = setInterval(() => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now
      setElapsed((e) => e + dt)
      const before = leftRef.current
      const after = before - dt
      // 3-2-1 ticks before the end of every step
      for (const mark of [3, 2, 1]) if (before > mark && after <= mark) beep(mark === 1)
      if (after <= 0) {
        const s = steps[index]
        // time of a set is over: ring; after the last set the next prep step says «Подход закончен…»
        if (s.kind === 'work') ring()
        goTo(index + 1)
      } else setLeft(after)
    }, 100)
    return () => clearInterval(id)
  }, [running, phase, index, steps, goTo])

  useEffect(() => {
    keepAwake(phase === 'run')
    return () => {
      keepAwake(false)
      stopSpeech()
    }
  }, [phase])

  useEffect(() => setMuted(!sound), [sound])

  const start = () => {
    unlockSound()
    setPhase('run')
    setRunning(true)
    goTo(0)
  }
  const restart = () => {
    setElapsed(0)
    setPhase('run')
    setRunning(true)
    goTo(0)
  }
  // «next» jumps between exercises, «done» finishes the current set early
  const nextExercise = () => {
    const j = steps.findIndex((s, k) => k > index && s.item > step.item)
    goTo(j === -1 ? steps.length : j)
  }
  const prevExercise = () => {
    const firstOfThis = steps.findIndex((s) => s.item === step.item)
    const target = index > firstOfThis + 1 ? firstOfThis : steps.findIndex((s) => s.item === Math.max(0, step.item - 1))
    goTo(target)
  }

  const total = totalSeconds(steps)
  const doneShare = Math.min(1, (steps.slice(0, index).reduce((t, s) => t + s.duration, 0) + (step.duration - left)) / total)

  // ------------------------------------------------ screens
  if (phase === 'intro') {
    return (
      <Shell onClose={onClose} title={workout.title}>
        <div className="mx-auto w-full max-w-xl px-4 pb-32">
          <p className="text-sm text-slate-500">
            {workout.items.length} {pluralize(workout.items.length, ['упражнение', 'упражнения', 'упражнений'])} · ~{Math.round(total / 60)} мин
          </p>
          <div className="mt-4 space-y-2">
            {workout.items.map((it, i) => (
              <div key={i} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2 pr-4">
                <div className="size-16 shrink-0 rounded-xl bg-slate-50">
                  <Visual item={it} mode="2d" className="size-16" />
                </div>
                <p className="min-w-0 flex-1 truncate font-semibold text-slate-900">{it.name}</p>
                <span className="shrink-0 rounded-lg bg-brand-50 px-2 py-1 text-sm font-bold text-brand-700 tabular-nums">{doseLabel(it.dose)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="fixed inset-x-0 bottom-0 border-t border-slate-100 bg-white/90 p-4 backdrop-blur">
          <button
            onClick={start}
            className="mx-auto flex w-full max-w-xl cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-600 py-4 text-lg font-bold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700"
          >
            <Play className="size-5 fill-current" /> Начать
          </button>
        </div>
      </Shell>
    )
  }

  if (phase === 'done') {
    return (
      <Shell onClose={onClose} title={workout.title}>
        <div className="mx-auto flex max-w-md flex-col items-center px-6 pt-10 text-center">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex size-24 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl shadow-emerald-500/30">
            <Trophy className="size-11" />
          </motion.div>
          <h2 className="mt-6 text-3xl font-extrabold text-slate-900">Готово!</h2>
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-3xl font-extrabold text-slate-900 tabular-nums">{clock(elapsed)}</p>
              <p className="text-sm text-slate-500">время</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-3xl font-extrabold text-slate-900 tabular-nums">{workout.items.length}</p>
              <p className="text-sm text-slate-500">{pluralize(workout.items.length, ['упражнение', 'упражнения', 'упражнений'])}</p>
            </div>
          </div>
          <div className="mt-8 flex w-full gap-3">
            <button onClick={restart} className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 py-3.5 font-semibold text-slate-700 hover:bg-slate-50">
              <RotateCcw className="size-4" /> Ещё раз
            </button>
            <button onClick={onClose} className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3.5 font-semibold text-white hover:bg-brand-700">
              <Check className="size-4" /> Закрыть
            </button>
          </div>
        </div>
      </Shell>
    )
  }

  const isWork = step.kind === 'work'
  const isRest = step.kind === 'rest'
  const accent = isWork ? 'text-brand-600' : isRest ? 'text-emerald-600' : 'text-amber-500'
  const label = step.kind === 'prep' ? (index === 0 ? 'Приготовьтесь' : 'Следующее упражнение') : isRest ? 'Отдых' : null

  return (
    <Shell
      onClose={onClose}
      title={`Упражнение ${step.item + 1} / ${workout.items.length}`}
      progress={doneShare}
      actions={
        <>
          <IconBtn label={mode === '3d' ? 'Рисунок' : '3D-модель'} onClick={() => setMode(mode === '3d' ? '2d' : '3d')} active={mode === '3d'}>
            <Box className="size-5" />
          </IconBtn>
          <IconBtn label={sound ? 'Выключить звук' : 'Включить звук'} onClick={() => setSound(!sound)}>
            {sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </IconBtn>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-40">
        <div className={clsx('relative aspect-square max-h-[42vh] w-full self-center overflow-hidden rounded-3xl', isRest ? 'bg-emerald-50' : 'bg-slate-50')}>
          <Visual item={item} mode={mode} className="size-full" />
          {mode === '3d' && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-500">Крутите пальцем</span>}
        </div>

        <div className="mt-5 text-center">
          {label && <p className={clsx('text-sm font-bold tracking-wide uppercase', accent)}>{label}</p>}
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">{item.name}</h1>
          {isWork && (
            <div className="mt-3 flex items-center justify-center gap-3">
              <Rounds set={step.set} sets={step.sets} />
              <span className="text-lg font-bold text-slate-700">{step.reps ? `${step.reps} ${pluralize(step.reps, ['повтор', 'повтора', 'повторов'])}` : 'на время'}</span>
            </div>
          )}
          {isRest && <p className="mt-2 text-slate-500">Дальше: подход {step.set + 1} из {step.sets}</p>}
          {step.kind === 'prep' && <p className="mt-2 text-slate-500">{doseLabel(item.dose)}{item.weight ? ` · ${item.weight}` : ''}</p>}
          {item.ex?.cues && step.kind !== 'rest' && (
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {item.ex.cues.map((c) => (
                <span key={c} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{c}</span>
              ))}
            </div>
          )}
        </div>

        <AnimatePresence mode="wait">
          <motion.p
            key={step.kind + index}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={clsx('mt-4 text-center text-7xl font-black tabular-nums sm:text-8xl', left <= 3.05 ? 'text-rose-500' : accent)}
          >
            {clock(left)}
          </motion.p>
        </AnimatePresence>
        <p className="mt-1 text-center text-xs text-slate-400 tabular-nums">Всего: {clock(elapsed)}</p>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-100 bg-white/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
          <IconBtn big label="Предыдущее упражнение" onClick={prevExercise}>
            <ChevronLeft className="size-6" />
          </IconBtn>
          {isWork ? (
            <button onClick={() => { ring(); goTo(index + 1) }} className="flex h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-bold text-white transition hover:bg-emerald-600">
              <Check className="size-5" /> Подход готов
            </button>
          ) : (
            <button onClick={() => goTo(index + 1)} className="flex h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-100 font-bold text-slate-700 transition hover:bg-slate-200">
              <SkipForward className="size-5" /> Пропустить
            </button>
          )}
          <button
            onClick={() => setRunning(!running)}
            aria-label={running ? 'Пауза' : 'Продолжить'}
            className="flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700"
          >
            {running ? <Pause className="size-6 fill-current" /> : <Play className="size-6 fill-current" />}
          </button>
          {!isWork && (
            <IconBtn big label="Добавить 15 секунд" onClick={() => setLeft((l) => l + 15)}>
              <Plus className="size-5" />
              <span className="text-xs font-bold">15</span>
            </IconBtn>
          )}
          <IconBtn big label="Следующее упражнение" onClick={nextExercise}>
            <ChevronRight className="size-6" />
          </IconBtn>
        </div>
      </div>
    </Shell>
  )
}

/** Sets shown as rounds: filled dots for done, a ring for the current one. */
function Rounds({ set, sets }) {
  if (sets <= 1) return null
  return (
    <div className="flex items-center gap-1.5" aria-label={`Подход ${set} из ${sets}`}>
      {Array.from({ length: sets }, (_, i) => (
        <span key={i} className={clsx('size-3 rounded-full', i + 1 < set ? 'bg-brand-600' : i + 1 === set ? 'bg-brand-600 ring-4 ring-brand-200' : 'bg-slate-200')} />
      ))}
      <span className="ml-1 text-sm font-semibold text-slate-500 tabular-nums">
        {set}/{sets}
      </span>
    </div>
  )
}

function IconBtn({ children, onClick, label, big, active }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        'flex shrink-0 cursor-pointer items-center justify-center rounded-2xl transition',
        big ? 'size-14 bg-slate-100 text-slate-700 hover:bg-slate-200' : 'size-10 hover:bg-slate-100',
        active ? 'bg-brand-50 text-brand-700' : !big && 'text-slate-500',
      )}
    >
      {children}
    </button>
  )
}

/** Full screen above the whole app (a portal: page transitions use transforms, which would trap `fixed`). */
function Shell({ children, onClose, title, progress, actions }) {
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-white">
      <div className="sticky top-0 z-10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-3 py-2.5">
          <button onClick={onClose} aria-label="Закрыть" className="flex size-10 cursor-pointer items-center justify-center rounded-2xl text-slate-500 hover:bg-slate-100">
            <X className="size-5" />
          </button>
          <p className="min-w-0 flex-1 truncate text-center font-semibold text-slate-800">{title}</p>
          {actions || <span className="size-10" />}
        </div>
        {progress !== undefined && (
          <div className="mx-auto h-1 max-w-xl px-4">
            <div className="h-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col pt-4">{children}</div>
    </div>,
    document.body,
  )
}
