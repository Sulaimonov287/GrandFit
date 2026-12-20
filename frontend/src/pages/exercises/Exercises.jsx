import clsx from 'clsx'
import { Box, Clock, Dumbbell, Image, Play } from 'lucide-react'
import { Suspense, lazy, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Modal, PageHeader, ScrollRow, Segmented, Spinner } from '@/components/ui'
import { ExerciseFigure } from '@/features/exercises/ExerciseFigure'
import { EXERCISES, EXERCISE_BY_ID, MUSCLES, PLACES, PROGRAMS, doseLabel } from '@/features/exercises/library'
import { buildSteps, fromProgram, totalSeconds } from '@/features/exercises/workout'
import { pluralize } from '@/lib/format'

const Exercise3D = lazy(() => import('@/features/exercises/Exercise3D'))

// a typical exercise for each muscle chip, drawn in the round icon
const CHIP_FIGURE = { all: 'burpee', legs: 'squat', glutes: 'glute-bridge', chest: 'pushup', back: 'pullup', shoulders: 'lateral-raise', arms: 'biceps-curl', core: 'crunch', cardio: 'jumping-jack', box: 'shadow-boxing', stretch: 'forward-fold' }
const GEAR = { dumbbell: 'гантели', barbell: 'штанга', bench: 'скамья', pullbar: 'турник', wall: 'стена' }

function Level({ value }) {
  return (
    <span className="flex gap-0.5" aria-label={`Сложность ${value} из 3`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={clsx('h-1.5 w-3 rounded-full', i <= value ? 'bg-brand-500' : 'bg-slate-200')} />
      ))}
    </span>
  )
}

function ProgramCard({ p }) {
  const w = fromProgram(p.id)
  const minutes = Math.round(totalSeconds(buildSteps(w.items, { pause: w.pause })) / 60)
  const hero = EXERCISE_BY_ID[p.steps[1]?.id || p.steps[0].id]
  return (
    <Link
      to={`/workout?program=${p.id}`}
      className="group relative flex h-44 w-64 shrink-0 overflow-hidden rounded-3xl p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg sm:w-72"
      style={{ background: `linear-gradient(135deg, ${p.color[0]}, ${p.color[1]})` }}
    >
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <p className="text-[11px] font-bold tracking-wide uppercase opacity-80">{PLACES[p.place].label}</p>
        <p className="mt-1 max-w-[62%] text-xl leading-tight font-extrabold">{p.title}</p>
        <p className="mt-auto flex items-center gap-1.5 text-sm font-semibold opacity-90">
          <Clock className="size-4" /> {minutes} мин · {p.steps.length} упр.
        </p>
      </div>
      <div className="absolute -right-5 -bottom-5 size-32 rounded-full bg-white/90 p-3 transition group-hover:scale-105">
        <ExerciseFigure ex={hero} className="size-full" floor={false} />
      </div>
      <span className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full bg-white/25 backdrop-blur transition group-hover:bg-white/40">
        <Play className="size-4 fill-current" />
      </span>
    </Link>
  )
}

function MuscleChip({ id, active, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[72px] shrink-0 cursor-pointer flex-col items-center gap-1.5">
      <span className={clsx('flex size-16 items-center justify-center overflow-hidden rounded-full p-1.5 transition', active ? 'bg-brand-600 ring-4 ring-brand-100' : 'bg-slate-100 hover:bg-slate-200')}>
        <span className="size-full rounded-full bg-white p-1">
          <ExerciseFigure ex={EXERCISE_BY_ID[CHIP_FIGURE[id]]} className="size-full" floor={false} playing={active} />
        </span>
      </span>
      <span className={clsx('text-xs font-semibold', active ? 'text-brand-700' : 'text-slate-600')}>{MUSCLES[id].label}</span>
    </button>
  )
}

function ExerciseCard({ ex, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(ex)} className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-left transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div className="relative aspect-square bg-gradient-to-b from-slate-50 to-slate-100/60 p-3">
        <ExerciseFigure ex={ex} className="size-full" />
        <span className="absolute bottom-2 left-2 rounded-lg bg-white/90 px-2 py-0.5 text-xs font-bold text-slate-800 tabular-nums shadow-xs">{doseLabel(ex.dose)}</span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="text-sm leading-snug font-bold text-slate-900">{ex.name}</p>
        <div className="mt-auto flex items-center justify-between">
          <span className="text-xs text-slate-500">{MUSCLES[ex.muscle].label}</span>
          <Level value={ex.level} />
        </div>
      </div>
    </button>
  )
}

/** One exercise: big animation or 3D, three cues, start. */
function ExerciseSheet({ ex, onClose }) {
  const [mode, setMode] = useState('2d')
  const navigate = useNavigate()
  if (!ex) return null
  return (
    <Modal open={!!ex} onClose={onClose} title={ex.name} size="lg">
      <div className="relative aspect-square max-h-[55vh] w-full overflow-hidden rounded-3xl bg-gradient-to-b from-slate-50 to-slate-100">
        {mode === '3d' ? (
          <Suspense fallback={<div className="flex size-full items-center justify-center"><Spinner /></div>}>
            <Exercise3D ex={ex} className="size-full" />
          </Suspense>
        ) : (
          <ExerciseFigure ex={ex} className="size-full p-4" />
        )}
        <div className="absolute top-3 right-3 flex rounded-xl bg-white/90 p-1 shadow-sm backdrop-blur">
          {[['2d', Image, 'Рисунок'], ['3d', Box, '3D']].map(([m, Icon, label]) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={clsx('flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition', mode === m ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100')}>
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
        {mode === '3d' && <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/85 px-3 py-1 text-xs font-medium text-slate-500">Крутите пальцем или мышкой</span>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="rounded-xl bg-brand-50 px-3 py-1.5 text-sm font-bold text-brand-700 tabular-nums">{doseLabel(ex.dose)}</span>
        <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-600">{MUSCLES[ex.muscle].label}</span>
        <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-600">{PLACES[ex.place].label}</span>
        {(ex.gear || []).map((g) => (
          <span key={g} className="flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-600">
            <Dumbbell className="size-3.5" /> {GEAR[g]}
          </span>
        ))}
      </div>

      <ol className="mt-4 space-y-2">
        {ex.cues.map((c, i) => (
          <li key={c} className="flex items-center gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{i + 1}</span>
            <span className="text-[15px] font-medium text-slate-800">{c}</span>
          </li>
        ))}
      </ol>

      <button
        type="button"
        onClick={() => navigate(`/workout?ex=${ex.id}`)}
        className="mt-5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3.5 text-base font-bold text-white shadow-lg shadow-brand-600/20 transition hover:bg-brand-700"
      >
        <Play className="size-5 fill-current" /> Начать с таймером
      </button>
    </Modal>
  )
}

export default function Exercises() {
  const [params, setParams] = useSearchParams()
  const place = params.get('place') || 'all'
  const muscle = params.get('muscle') || 'all'
  const open = EXERCISE_BY_ID[params.get('open')] || null
  const set = (patch) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) v && v !== 'all' ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const list = useMemo(() => EXERCISES.filter((e) => (place === 'all' || e.place === place) && (muscle === 'all' || e.muscle === muscle)), [place, muscle])
  const programs = PROGRAMS.filter((p) => place === 'all' || p.place === place)
  const muscles = Object.keys(MUSCLES).filter((m) => m === 'all' || EXERCISES.some((e) => e.muscle === m && (place === 'all' || e.place === place)))

  return (
    <div>
      <PageHeader title="Упражнения" description="Смотрите, как делать, и тренируйтесь с таймером" />

      <Segmented
        value={place}
        onChange={(v) => set({ place: v, muscle: 'all' })}
        options={[{ value: 'all', label: 'Все' }, ...Object.entries(PLACES).map(([value, p]) => ({ value, label: p.label }))]}
      />

      {programs.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-extrabold text-slate-900">Готовые тренировки</h2>
          <ScrollRow className="-mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="flex gap-3 pb-2">
              {programs.map((p) => (
                <ProgramCard key={p.id} p={p} />
              ))}
            </div>
          </ScrollRow>
        </section>
      )}

      <section className="mt-6">
        <ScrollRow className="-mx-4 px-4 sm:mx-0 sm:px-0" active={muscle}>
          <div className="flex gap-2 pb-2">
            {muscles.map((m) => (
              <MuscleChip key={m} id={m} active={muscle === m} onClick={() => set({ muscle: m })} />
            ))}
          </div>
        </ScrollRow>
      </section>

      <section className="mt-4">
        <p className="mb-3 text-sm text-slate-500">
          {list.length} {pluralize(list.length, ['упражнение', 'упражнения', 'упражнений'])}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {list.map((ex) => (
            <ExerciseCard key={ex.id} ex={ex} onOpen={(e) => set({ open: e.id })} />
          ))}
        </div>
      </section>

      <ExerciseSheet ex={open} onClose={() => set({ open: null })} />
    </div>
  )
}
