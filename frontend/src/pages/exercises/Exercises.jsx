import clsx from 'clsx'
import { Clock, Dumbbell, Play } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Modal, PageHeader, ScrollRow, Segmented } from '@/components/ui'
import { MuscleIcon } from '@/features/exercises/MuscleIcon'
import { EXERCISES, EXERCISE_BY_ID, MUSCLES, PLACES, PROGRAMS, doseLabel } from '@/features/exercises/library'
import { buildSteps, fromProgram, totalSeconds } from '@/features/exercises/workout'
import { pluralize } from '@/lib/format'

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
      <MuscleIcon muscle={hero.muscle} className="absolute -right-6 -bottom-6 size-32 rounded-full opacity-30 transition group-hover:scale-105" iconClassName="size-16" />
      <span className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full bg-white/25 backdrop-blur transition group-hover:bg-white/40">
        <Play className="size-4 fill-current" />
      </span>
    </Link>
  )
}

function MuscleChip({ id, active, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[72px] shrink-0 cursor-pointer flex-col items-center gap-1.5">
      <MuscleIcon muscle={id} className={clsx('size-14 rounded-full transition', active ? 'ring-4 ring-brand-200' : 'opacity-80 hover:opacity-100')} iconClassName="size-6" />
      <span className={clsx('text-xs font-semibold', active ? 'text-brand-700' : 'text-slate-600')}>{MUSCLES[id].label}</span>
    </button>
  )
}

function ExerciseCard({ ex, onOpen }) {
  return (
    <button type="button" onClick={() => onOpen(ex)} className="group flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-left transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div className="relative">
        <MuscleIcon muscle={ex.muscle} className="h-24 w-full" iconClassName="size-10" />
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

/** One exercise: what it works, three cues, start with the timer. */
function ExerciseSheet({ ex, onClose }) {
  const navigate = useNavigate()
  if (!ex) return null
  return (
    <Modal open={!!ex} onClose={onClose} title={ex.name} size="md">
      <div className="flex flex-wrap items-center gap-2">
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
      <PageHeader title="Упражнения" description="Короткие подсказки и тренировки с таймером" />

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
