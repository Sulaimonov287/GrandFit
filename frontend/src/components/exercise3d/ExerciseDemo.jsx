import clsx from 'clsx'
import { CheckCircle2, ChevronLeft, ChevronRight, Hand, Loader2, Pause, PersonStanding, Play, Repeat, Timer } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Badge, Modal } from '@/components/ui'
import { findDemo, findDemosInText } from './motions'

const ExerciseStage = lazy(() => import('./ExerciseStage'))

const LOOK_KEY = 'gf_3d_look'
const SPEEDS = [0.5, 1, 1.5]

function useLook() {
  const [look, setLook] = useState(() => localStorage.getItem(LOOK_KEY) || 'alex')
  return [look, (v) => (localStorage.setItem(LOOK_KEY, v), setLook(v))]
}

/** 3D stage + controls: play/pause, speed, character, rep counter. */
export function DemoPlayer({ demo, className, freeze, tall = false }) {
  const [look, setLook] = useLook()
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [reps, setReps] = useState(0)
  useEffect(() => setReps(0), [demo?.id, demo?.props])

  return (
    <div className={clsx('relative overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-50 via-white to-slate-100 ring-1 ring-slate-200', tall ? 'aspect-[4/5] sm:aspect-[4/3]' : 'aspect-[4/3]', className)}>
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-slate-400">
            <Loader2 className="size-6 animate-spin" />
          </div>
        }
      >
        <ExerciseStage demo={demo} look={look} speed={speed} playing={playing} freeze={freeze} onRep={setReps} className="absolute inset-0" />
      </Suspense>

      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur">
          <PersonStanding className="size-3.5 text-brand-600" /> 3D · {demo.title}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white tabular-nums" title="Повторений показано">
          <Repeat className="size-3.5" /> {reps}
        </span>
      </div>

      <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            title={playing ? 'Пауза' : 'Продолжить'}
            className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-slate-900 text-white shadow-md transition hover:bg-slate-700"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
          </button>
          <div className="flex rounded-full bg-white/90 p-0.5 shadow-sm backdrop-blur">
            {SPEEDS.map((s) => (
              <button key={s} type="button" onClick={() => setSpeed(s)} className={clsx('cursor-pointer rounded-full px-2 py-1 text-xs font-semibold transition', speed === s ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900')}>
                {s}×
              </button>
            ))}
          </div>
        </div>
        <div className="flex rounded-full bg-white/90 p-0.5 shadow-sm backdrop-blur">
          {[['alex', 'Алекс'], ['mira', 'Мира']].map(([v, label]) => (
            <button key={v} type="button" onClick={() => setLook(v)} className={clsx('cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition', look === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <span className="pointer-events-none absolute right-3 bottom-14 hidden items-center gap-1 text-[11px] text-slate-400 sm:inline-flex">
        <Hand className="size-3" /> потяните, чтобы повернуть
      </span>
    </div>
  )
}

/** Technique: muscles + cues */
export function DemoTips({ demo }) {
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-slate-500">
        <span className="font-semibold text-slate-700">Работают:</span> {demo.motion.muscles}
      </p>
      <ul className="space-y-1.5">
        {demo.motion.cues.map((c) => (
          <li key={c} className="flex gap-2 text-sm text-slate-700">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> {c}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Exercises of a plan/answer shown one by one in 3D.
 * items: [{ name, sets?, reps?, weight?, rest_sec?, notes? }], start: index to open on
 */
export function ExerciseDemoModal({ open, onClose, items, start = 0 }) {
  const list = useMemo(() => (items || []).map((e, i) => ({ ...e, i, demo: findDemo(e.name) })).filter((e) => e.demo), [items])
  const [pos, setPos] = useState(() => Math.max(0, list.findIndex((e) => e.i === start)))
  const cur = list[pos]
  if (!cur) return null
  const go = (d) => setPos((p) => (p + d + list.length) % list.length)

  return (
    <Modal open={open} onClose={onClose} size="lg" title={cur.name} description={cur.demo.title !== cur.name ? `Анимация: ${cur.demo.title}` : 'Как правильно выполнять'}>
      <div className="grid gap-5 md:grid-cols-[1.25fr_1fr]">
        <DemoPlayer demo={cur.demo} tall />
        <div className="flex flex-col gap-4">
          {(cur.sets || cur.reps || cur.weight || cur.rest_sec) && (
            <div className="flex flex-wrap gap-1.5">
              {cur.sets ? <Badge tone="brand">{cur.sets} × {cur.reps || '—'}</Badge> : cur.reps ? <Badge tone="brand">{cur.reps}</Badge> : null}
              {cur.weight && <Badge tone="violet">{cur.weight}</Badge>}
              {cur.rest_sec ? (
                <Badge>
                  <Timer className="size-3" /> отдых {cur.rest_sec} с
                </Badge>
              ) : null}
            </div>
          )}
          <DemoTips demo={cur.demo} />
          {cur.notes && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{cur.notes}</p>}
          {list.length > 1 && (
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => go(-1)} className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
                <ChevronLeft className="size-4" /> Назад
              </button>
              <span className="text-xs text-slate-400 tabular-nums">
                {pos + 1} / {list.length}
              </span>
              <button type="button" onClick={() => go(1)} className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">
                Дальше <ChevronRight className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** Small «3D» button next to an exercise; renders nothing if there is no animation for it. */
export function Exercise3DButton({ items, index, className }) {
  const [open, setOpen] = useState(false)
  const has = useMemo(() => !!findDemo(items?.[index]?.name), [items, index])
  if (!has) return null
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        title="Показать упражнение в 3D"
        className={clsx(
          'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-[11px] font-bold text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-100',
          className,
        )}
      >
        <PersonStanding className="size-3.5" /> 3D
      </button>
      {open && <ExerciseDemoModal open={open} onClose={() => setOpen(false)} items={items} start={index} />}
    </>
  )
}

/** Under an assistant answer: «Показать в 3D» chips for the exercises it mentions. */
export function ExerciseChips({ text }) {
  const found = useMemo(() => findDemosInText(text), [text])
  const [open, setOpen] = useState(null)
  if (!found.length) return null
  const items = found.map((f) => ({ name: f.name }))
  return (
    <div className="mt-2">
      <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
        <PersonStanding className="size-3.5" /> Показать в 3D
      </p>
      <div className="flex flex-wrap gap-1.5">
        {found.map((f, i) => (
          <button
            key={f.name}
            type="button"
            onClick={() => setOpen(i)}
            className="cursor-pointer rounded-full border border-brand-100 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-100"
          >
            {f.name}
          </button>
        ))}
      </div>
      {open !== null && <ExerciseDemoModal open onClose={() => setOpen(null)} items={items} start={open} />}
    </div>
  )
}
