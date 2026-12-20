import clsx from 'clsx'
import { Beef, ChevronDown, Copy, Droplets, Dumbbell, Flame, Play, Plus, Timer, Trash2, Users, Wheat } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/api/client'
import { useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { EASE_OUT, ProgressRing } from '@/components/motion'
import { Badge, Button, Field, Input, Modal, Select, Switch, Textarea } from '@/components/ui'
import { ExerciseFigure } from '@/features/exercises/ExerciseFigure'
import { EXERCISES, matchExercise } from '@/features/exercises/library'
import { WEEKDAYS } from '@/lib/constants'
import { fmtDate, num } from '@/lib/format'

export const MACROS = [
  { key: 'protein', label: 'Белки', unit: 'г', color: '#ef4444', icon: Beef },
  { key: 'fat', label: 'Жиры', unit: 'г', color: '#f59e0b', icon: Droplets },
  { key: 'carbs', label: 'Углеводы', unit: 'г', color: '#0ea5e9', icon: Wheat },
]

export function mealTotals(meal) {
  return (meal.items || []).reduce(
    (t, it) => ({
      kcal: t.kcal + (Number(it.kcal) || 0),
      protein: t.protein + (Number(it.protein) || 0),
      fat: t.fat + (Number(it.fat) || 0),
      carbs: t.carbs + (Number(it.carbs) || 0),
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  )
}

export function planTotals(plan) {
  return (plan.meals || []).map(mealTotals).reduce(
    (t, m) => ({ kcal: t.kcal + m.kcal, protein: t.protein + m.protein, fat: t.fat + m.fat, carbs: t.carbs + m.carbs }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  )
}

// ---------------------------------------------------------------- viewers
export function TrainingPlanView({ plan, compact = false }) {
  const today = (new Date().getDay() + 6) % 7
  const [open, setOpen] = useState(() => (plan.days.some((d) => d.weekday === today) ? today : plan.days[0]?.weekday))
  const days = [...plan.days].sort((a, b) => a.weekday - b.weekday)

  return (
    <div>
      {!compact && (
        <div className="mb-4 grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w, i) => {
            const d = plan.days.find((x) => x.weekday === i)
            return (
              <button
                key={w}
                disabled={!d}
                onClick={() => setOpen(i)}
                className={clsx(
                  'relative flex cursor-pointer flex-col items-center rounded-xl py-2 text-xs font-semibold transition disabled:cursor-default',
                  d ? 'text-slate-800 hover:bg-slate-50' : 'text-slate-300',
                )}
              >
                {open === i && d && <motion.span layoutId={`day-${plan.id}`} className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-200" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                <span className="relative">{w}</span>
                <span className={clsx('relative mt-1 size-1.5 rounded-full', d ? (i === today ? 'bg-emerald-500' : 'bg-brand-500') : 'bg-slate-200')} />
              </button>
            )
          })}
        </div>
      )}
      <div className="space-y-2">
        {days.map((d) => {
          const isOpen = open === d.weekday
          return (
            <div key={d.weekday} className={clsx('overflow-hidden rounded-xl border transition-colors', isOpen ? 'border-brand-200 bg-white' : 'border-slate-200 bg-white/60')}>
              <button onClick={() => setOpen(isOpen ? null : d.weekday)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left">
                <span className={clsx('flex size-9 items-center justify-center rounded-lg text-xs font-bold', d.weekday === today ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600')}>
                  {WEEKDAYS[d.weekday]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{d.title}</p>
                  <p className="text-xs text-slate-500">{d.exercises.length} упражнений</p>
                </div>
                <motion.span animate={{ rotate: isOpen ? 180 : 0 }}>
                  <ChevronDown className="size-4 text-slate-400" />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {d.exercises.map((e, i) => {
                        const pic = matchExercise(e.name)
                        return (
                        <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="flex items-start gap-3 px-4 py-2.5">
                          {pic ? (
                            <Link to={`/exercises?open=${pic.id}`} title="Как делать" className="size-12 shrink-0 rounded-xl bg-slate-50 p-0.5 transition hover:bg-brand-50">
                              <ExerciseFigure ex={pic} className="size-full" floor={false} />
                            </Link>
                          ) : (
                            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{i + 1}</span>
                          )}
                          {/* phones: badges go under the name so the name keeps the full width */}
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium wrap-break-word text-slate-800">{e.name}</p>
                            {e.notes && <p className="text-xs wrap-break-word text-slate-500">{e.notes}</p>}
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-xs sm:max-w-[55%] sm:shrink-0 sm:justify-end">
                            {e.sets && <Badge tone="brand">{e.sets} × {e.reps || '—'}</Badge>}
                            {!e.sets && e.reps && <Badge tone="brand">{e.reps}</Badge>}
                            {e.weight && <Badge tone="violet">{e.weight}</Badge>}
                            {e.rest_sec ? (
                              <Badge>
                                <Timer className="size-3" /> {e.rest_sec}с
                              </Badge>
                            ) : null}
                          </div>
                          </div>
                        </motion.div>
                        )
                      })}
                      {d.exercises.some((e) => e.name) && (
                        <div className="px-4 py-3">
                          <Link
                            to={`/workout?plan=${plan.id}&day=${d.weekday}`}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
                          >
                            <Play className="size-4 fill-current" /> Начать тренировку с таймером
                          </Link>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function MacroBars({ totals, targets }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <div className="flex items-center gap-3 rounded-xl bg-gradient-to-br from-orange-50 to-rose-50 p-3">
        <ProgressRing value={totals.kcal} max={targets.calories || totals.kcal || 1} size={52} stroke={5} color="#f97316">
          <Flame className="size-4.5 text-orange-500" />
        </ProgressRing>
        <div>
          <p className="text-xs text-slate-500">Калории</p>
          <p className="font-bold text-slate-900 tabular-nums">
            {num(totals.kcal)}
            {targets.calories ? <span className="font-normal text-slate-400"> / {targets.calories}</span> : ''}
          </p>
        </div>
      </div>
      {MACROS.map((m) => {
        const target = targets[m.key]
        const pct = target ? Math.min(100, (totals[m.key] / target) * 100) : 0
        return (
          <div key={m.key} className="rounded-xl border border-slate-100 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-500">
                <m.icon className="size-3.5" style={{ color: m.color }} /> {m.label}
              </span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {num(totals[m.key])}
                {target ? `/${target}` : ''} {m.unit}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <motion.div className="h-full rounded-full" style={{ background: m.color }} initial={{ width: 0 }} animate={{ width: `${target ? pct : 100}%` }} transition={{ duration: 0.9, ease: EASE_OUT }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function NutritionPlanView({ plan }) {
  const totals = planTotals(plan)
  return (
    <div className="space-y-4">
      <MacroBars totals={totals} targets={plan} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {plan.meals.map((meal, i) => {
          const t = mealTotals(meal)
          return (
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, ease: EASE_OUT }} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-900">
                  {meal.name} {meal.time && <span className="ml-1 text-sm font-medium text-slate-400">{meal.time}</span>}
                </p>
                <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-600">{num(t.kcal)} ккал</span>
              </div>
              <ul className="mt-2 space-y-1">
                {meal.items.map((it, j) => (
                  <li key={j} className="flex justify-between gap-2 text-sm">
                    <span className="truncate text-slate-700">
                      {it.food} {it.grams ? <span className="text-slate-400">· {num(it.grams)} г</span> : null}
                    </span>
                    <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                      Б{num(it.protein)} Ж{num(it.fat)} У{num(it.carbs)}
                    </span>
                  </li>
                ))}
              </ul>
            </motion.div>
          )
        })}
      </div>
      {plan.water_ml ? (
        <p className="flex items-center gap-2 text-sm text-sky-700">
          <Droplets className="size-4" /> Норма воды: <b>{(plan.water_ml / 1000).toFixed(1)} л</b> в день
        </p>
      ) : null}
    </div>
  )
}

export function PlanHeader({ plan, kind, onEdit, onDelete, onAssign, canEdit }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={clsx('flex size-8 items-center justify-center rounded-lg', kind === 'training' ? 'bg-brand-50 text-brand-600' : 'bg-orange-50 text-orange-600')}>
            {kind === 'training' ? <Dumbbell className="size-4" /> : <Flame className="size-4" />}
          </span>
          <h3 className="text-lg font-semibold text-slate-900">{plan.title}</h3>
          {!plan.is_active && <Badge>Неактивен</Badge>}
          {plan.level && <Badge tone="violet">{plan.level}</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {plan.goal && <>🎯 {plan.goal} · </>}
          {plan.author ? `Автор: ${plan.author.full_name}` : ''}
          {plan.start_date && ` · ${fmtDate(plan.start_date, 'd MMM')} — ${plan.end_date ? fmtDate(plan.end_date, 'd MMM') : '…'}`}
        </p>
        {plan.notes && <p className="mt-2 max-w-2xl rounded-lg bg-amber-50/70 px-3 py-2 text-sm text-amber-900">💡 {plan.notes}</p>}
      </div>
      {canEdit && (
        <div className="flex gap-1">
          {onAssign && <Button size="sm" variant="ghost" icon={Users} onClick={onAssign}>Группе</Button>}
          <Button size="sm" variant="secondary" onClick={onEdit}>Изменить</Button>
          <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={onDelete} />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- editors
const blankExercise = () => ({ name: '', sets: 3, reps: '10', weight: '', rest_sec: 60, notes: '' })
const blankItem = () => ({ food: '', grams: '', kcal: '', protein: '', fat: '', carbs: '' })
const toNum = (v) => (v === '' || v == null ? null : Number(v))

function cleanTraining(f) {
  return {
    ...f,
    start_date: f.start_date || null,
    end_date: f.end_date || null,
    days: f.days.map((d) => ({
      ...d,
      weekday: Number(d.weekday),
      exercises: d.exercises
        .filter((e) => e.name.trim())
        .map((e) => ({ ...e, sets: toNum(e.sets), rest_sec: toNum(e.rest_sec), reps: e.reps || null, weight: e.weight || null, notes: e.notes || null })),
    })),
  }
}

function cleanNutrition(f) {
  return {
    ...f,
    calories: toNum(f.calories),
    protein: toNum(f.protein),
    fat: toNum(f.fat),
    carbs: toNum(f.carbs),
    water_ml: toNum(f.water_ml),
    meals: f.meals.map((m) => ({
      name: m.name,
      time: m.time || null,
      items: m.items.filter((i) => i.food.trim()).map((i) => ({ food: i.food, grams: toNum(i.grams), kcal: toNum(i.kcal), protein: toNum(i.protein), fat: toNum(i.fat), carbs: toNum(i.carbs) })),
    })),
  }
}

export function PlanEditor({ open, onClose, kind, plan, athleteId, athletes }) {
  const isTraining = kind === 'training'
  const [form, setForm] = useState(null)

  useEffect(() => {
    if (!open) return
    setForm(
      plan
        ? structuredClone(plan)
        : isTraining
          ? { athlete_id: athleteId || '', title: '', goal: '', level: '', start_date: '', end_date: '', is_active: true, notes: '', days: [{ weekday: 0, title: 'Тренировка A', exercises: [blankExercise()] }] }
          : { athlete_id: athleteId || '', title: '', goal: '', calories: '', protein: '', fat: '', carbs: '', water_ml: 2000, is_active: true, notes: '', meals: [{ name: 'Завтрак', time: '08:00', items: [blankItem()] }] },
    )
  }, [open, plan, isTraining, athleteId])

  const save = useApiMutation(
    (body) => (plan?.id ? api.patch(`/plans/${kind}/${plan.id}`, body) : api.post(`/plans/${kind}`, body)),
    { invalidate: ['plans', 'my-day'], success: 'План сохранён', onSuccess: onClose },
  )

  const totals = useMemo(() => (form && !isTraining ? planTotals(cleanNutrition(form)) : null), [form, isTraining])
  if (!form) return null
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setDay = (i, patch) => set({ days: form.days.map((d, j) => (j === i ? { ...d, ...patch } : d)) })
  const setEx = (di, ei, patch) => setDay(di, { exercises: form.days[di].exercises.map((e, j) => (j === ei ? { ...e, ...patch } : e)) })
  const setMeal = (i, patch) => set({ meals: form.meals.map((m, j) => (j === i ? { ...m, ...patch } : m)) })
  const setItem = (mi, ii, patch) => setMeal(mi, { items: form.meals[mi].items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) })

  const submit = () => {
    const body = isTraining ? cleanTraining(form) : cleanNutrition(form)
    if (!plan?.id) body.athlete_id = Number(body.athlete_id || athleteId)
    else delete body.athlete_id
    delete body.id
    delete body.author
    delete body.created_at
    save.mutate(body)
  }

  const usedDays = new Set(form.days?.map((d) => Number(d.weekday)))

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={plan?.id ? 'Редактирование плана' : isTraining ? 'Новая программа тренировок' : 'Новый рацион питания'}
      description={isTraining ? 'Распишите тренировки по дням недели — они появятся в «Моём дне» спортсмена' : 'Приёмы пищи с КБЖУ — итог считается автоматически'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button onClick={submit} loading={save.isPending} disabled={!form.title || (!plan?.id && !(form.athlete_id || athleteId))}>Сохранить</Button>
        </>
      }
    >
      {/* names from the library: a matched exercise gets its picture and timer in the athlete's plan */}
      <datalist id="gf-exercise-library">
        {EXERCISES.map((x) => (
          <option key={x.id} value={x.name} />
        ))}
      </datalist>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        {!plan?.id && !athleteId && (
          <Field label="Спортсмен" required className="sm:col-span-6">
            <Select value={form.athlete_id} onChange={(e) => set({ athlete_id: e.target.value })} placeholder="Выберите спортсмена" options={(athletes || []).map((a) => ({ value: a.id, label: a.full_name }))} />
          </Field>
        )}
        <Field label="Название" required className="sm:col-span-4">
          <Input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder={isTraining ? 'Подготовка к соревнованиям' : 'Рацион на сушку'} />
        </Field>
        <Field label="Цель" className="sm:col-span-2">
          <Input value={form.goal || ''} onChange={(e) => set({ goal: e.target.value })} />
        </Field>
        {isTraining ? (
          <>
            <Field label="Уровень" className="sm:col-span-2">
              <Input value={form.level || ''} onChange={(e) => set({ level: e.target.value })} placeholder="Начальный / Pro" />
            </Field>
            <Field label="С даты" className="sm:col-span-2">
              <Input type="date" value={form.start_date || ''} onChange={(e) => set({ start_date: e.target.value })} />
            </Field>
            <Field label="По дату" className="sm:col-span-2">
              <Input type="date" value={form.end_date || ''} onChange={(e) => set({ end_date: e.target.value })} />
            </Field>
          </>
        ) : (
          <>
            {[
              ['calories', 'Ккал / день'],
              ['protein', 'Белки, г'],
              ['fat', 'Жиры, г'],
              ['carbs', 'Углеводы, г'],
              ['water_ml', 'Вода, мл'],
            ].map(([k, label]) => (
              <Field key={k} label={label} className={k === 'calories' ? 'sm:col-span-2' : ''}>
                <Input type="number" min={0} value={form[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} />
              </Field>
            ))}
          </>
        )}
        <Field label="Заметки тренера" className="sm:col-span-6">
          <Textarea rows={2} value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <div className="sm:col-span-6">
          <Switch checked={form.is_active} onChange={(v) => set({ is_active: v })} label="План активен" />
        </div>
      </div>

      {/* --- Training days --- */}
      {isTraining && (
        <div className="mt-6 space-y-4">
          <AnimatePresence initial={false}>
            {form.days.map((d, di) => (
              <motion.div key={di} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-28">
                    <Select value={d.weekday} onChange={(e) => setDay(di, { weekday: Number(e.target.value) })} options={WEEKDAYS.map((w, i) => ({ value: i, label: w }))} />
                  </div>
                  <Input className="flex-1" value={d.title} onChange={(e) => setDay(di, { title: e.target.value })} placeholder="Название тренировки" />
                  <Button size="icon" variant="ghost" icon={Copy} title="Дублировать" onClick={() => set({ days: [...form.days, { ...structuredClone(d), weekday: [0, 1, 2, 3, 4, 5, 6].find((x) => !usedDays.has(x)) ?? d.weekday }] })} />
                  <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => set({ days: form.days.filter((_, j) => j !== di) })} />
                </div>
                <div className="mt-3 space-y-2">
                  <div className="hidden grid-cols-12 gap-2 px-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase md:grid">
                    <span className="col-span-4">Упражнение</span><span className="col-span-1">Подх.</span><span className="col-span-2">Повт.</span><span className="col-span-2">Вес</span><span className="col-span-2">Отдых, с</span>
                  </div>
                  {d.exercises.map((e, ei) => (
                    <div key={ei} className="grid grid-cols-6 gap-2 md:grid-cols-12">
                      <input className="input col-span-6 py-2 md:col-span-4" list="gf-exercise-library" placeholder="Упражнение" value={e.name} onChange={(ev) => setEx(di, ei, { name: ev.target.value })} />
                      <input className="input col-span-1 py-2" type="number" min={1} value={e.sets ?? ''} onChange={(ev) => setEx(di, ei, { sets: ev.target.value })} />
                      <input className="input col-span-2 py-2" placeholder="10" value={e.reps ?? ''} onChange={(ev) => setEx(di, ei, { reps: ev.target.value })} />
                      <input className="input col-span-2 py-2 md:col-span-2" placeholder="кг" value={e.weight ?? ''} onChange={(ev) => setEx(di, ei, { weight: ev.target.value })} />
                      <input className="input col-span-1 py-2 md:col-span-2" type="number" min={0} value={e.rest_sec ?? ''} onChange={(ev) => setEx(di, ei, { rest_sec: ev.target.value })} />
                      <button onClick={() => setDay(di, { exercises: d.exercises.filter((_, j) => j !== ei) })} className="col-span-6 flex cursor-pointer items-center justify-center text-slate-300 hover:text-rose-600 md:col-span-1">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                  <Button size="xs" variant="ghost" icon={Plus} onClick={() => setDay(di, { exercises: [...d.exercises, blankExercise()] })}>Упражнение</Button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <Button variant="secondary" icon={Plus} disabled={form.days.length >= 7} onClick={() => set({ days: [...form.days, { weekday: [0, 1, 2, 3, 4, 5, 6].find((x) => !usedDays.has(x)) ?? 0, title: `Тренировка ${String.fromCharCode(65 + form.days.length)}`, exercises: [blankExercise()] }] })}>
            Добавить тренировочный день
          </Button>
        </div>
      )}

      {/* --- Meals --- */}
      {!isTraining && (
        <div className="mt-6 space-y-4">
          {totals && <MacroBars totals={totals} targets={cleanNutrition(form)} />}
          <AnimatePresence initial={false}>
            {form.meals.map((m, mi) => (
              <motion.div key={mi} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex items-center gap-2">
                  <Input className="flex-1" value={m.name} onChange={(e) => setMeal(mi, { name: e.target.value })} placeholder="Приём пищи" />
                  <Input type="time" className="w-32" value={m.time || ''} onChange={(e) => setMeal(mi, { time: e.target.value })} />
                  <span className="hidden rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-orange-600 sm:block">{num(mealTotals(cleanNutrition({ ...form, meals: [m] }).meals[0]).kcal)} ккал</span>
                  <Button size="icon" variant="danger-ghost" icon={Trash2} onClick={() => set({ meals: form.meals.filter((_, j) => j !== mi) })} />
                </div>
                <div className="mt-3 space-y-2">
                  {m.items.map((it, ii) => (
                    <div key={ii} className="grid grid-cols-6 gap-2 md:grid-cols-12">
                      <input className="input col-span-6 py-2" placeholder="Продукт" value={it.food} onChange={(e) => setItem(mi, ii, { food: e.target.value })} />
                      {['grams', 'kcal', 'protein', 'fat', 'carbs'].map((k) => (
                        <input key={k} className="input col-span-1 px-2 py-2" type="number" min={0} placeholder={{ grams: 'г', kcal: 'ккал', protein: 'Б', fat: 'Ж', carbs: 'У' }[k]} value={it[k] ?? ''} onChange={(e) => setItem(mi, ii, { [k]: e.target.value })} />
                      ))}
                      <button onClick={() => setMeal(mi, { items: m.items.filter((_, j) => j !== ii) })} className="col-span-1 flex cursor-pointer items-center justify-center text-slate-300 hover:text-rose-600">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                  <Button size="xs" variant="ghost" icon={Plus} onClick={() => setMeal(mi, { items: [...m.items, blankItem()] })}>Продукт</Button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <Button variant="secondary" icon={Plus} onClick={() => set({ meals: [...form.meals, { name: 'Перекус', time: '', items: [blankItem()] }] })}>
            Добавить приём пищи
          </Button>
        </div>
      )}
    </Modal>
  )
}

export function AssignGroupModal({ open, onClose, kind, plan }) {
  const refs = useRefs()
  const [groupId, setGroupId] = useState('')
  const assign = useApiMutation((gid) => api.post(`/plans/${kind}/${plan.id}/assign-group`, { group_id: Number(gid) }), {
    invalidate: ['plans'],
    success: (r) => `План назначен ${r.created} спортсменам группы «${r.group}»`,
    onSuccess: onClose,
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Назначить всей группе"
      description="Каждый участник получит копию плана и уведомление"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button disabled={!groupId} loading={assign.isPending} onClick={() => assign.mutate(groupId)}>Назначить</Button>
        </>
      }
    >
      <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Выберите группу" options={refs.groupOptions} />
    </Modal>
  )
}
