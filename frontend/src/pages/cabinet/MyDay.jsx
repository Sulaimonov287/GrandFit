import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { addDays, addWeeks, format, isSameDay, isToday, parseISO, startOfWeek } from 'date-fns'
import { dateLocale } from '@/i18n/dateLocale'
import { Check, ChevronLeft, ChevronRight, Droplet, MapPin, MessageCircle, Moon, Pencil, Play, Plus, Scale, Trash2, User } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts'
import { api, errorMessage } from '@/api/client'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useApiMutation } from '@/api/hooks'
import { CHART, ChartTooltip } from '@/components/charts'
import { EASE_OUT, ProgressRing, SPRING, Stagger, StaggerItem } from '@/components/motion'
import { Button, Card, CardHeader, EmptyState, FormModal, PageHeader, Spinner } from '@/components/ui'
import { fmtDate, fmtTime, isoDate, num, pluralize } from '@/lib/format'
import { toast } from 'sonner'
import { mealTotals } from '../plans/planUi'
import { useAthletePicker } from './useAthletePicker'

export const CATEGORIES = {
  workout: { label: 'Тренировка', emoji: '🏋️', color: '#6366f1' },
  meal: { label: 'Питание', emoji: '🍽️', color: '#f97316' },
  sleep: { label: 'Сон', emoji: '😴', color: '#8b5cf6' },
  study: { label: 'Учёба', emoji: '📚', color: '#0ea5e9' },
  work: { label: 'Работа', emoji: '💼', color: '#64748b' },
  recovery: { label: 'Восстановление', emoji: '🧘', color: '#10b981' },
  other: { label: 'Другое', emoji: '✨', color: '#ec4899' },
}
const MOODS = ['😫', '😕', '😐', '🙂', '🤩']
const GLASS = 250

function WeekStrip({ selected, onSelect, athleteId }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(selected, { weekStartsOn: 1 }))
  const { data: week = [] } = useApi('my-week', '/me/week', { start: isoDate(weekStart), athlete_id: athleteId })
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  return (
    <Card className="mb-6 p-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" icon={ChevronLeft} onClick={() => setWeekStart((w) => addWeeks(w, -1))} />
        <div className="grid flex-1 grid-cols-7 gap-1">
          {days.map((d, i) => {
            const info = week[i]
            const active = isSameDay(d, selected)
            return (
              <motion.button
                key={d.toISOString()}
                whileTap={{ scale: 0.94 }}
                onClick={() => onSelect(d)}
                className={clsx('relative flex cursor-pointer flex-col items-center rounded-xl py-2.5 transition-colors', active ? 'text-white' : 'text-slate-700 hover:bg-slate-50')}
              >
                {active && <motion.span layoutId="day-pill" transition={SPRING} className="gradient-brand absolute inset-0 rounded-xl shadow-lg shadow-brand-500/30" />}
                <span className={clsx('relative text-[11px] font-semibold uppercase', active ? 'text-white/80' : 'text-slate-400')}>{format(d, 'EEEEEE', { locale: dateLocale() })}</span>
                <span className="relative mt-0.5 text-lg font-bold">{format(d, 'd')}</span>
                <span className="relative mt-1 flex h-1.5 gap-0.5">
                  {(info?.colors || []).slice(0, 3).map((c) => (
                    <span key={c} className="size-1.5 rounded-full" style={{ background: active ? '#fff' : c }} />
                  ))}
                  {info?.events > 0 && <span className={clsx('size-1.5 rounded-full', active ? 'bg-white/70' : 'bg-slate-300')} />}
                </span>
                {isToday(d) && !active && <span className="absolute top-1 right-1/2 size-1 translate-x-4 rounded-full bg-rose-500" />}
              </motion.button>
            )
          })}
        </div>
        <Button variant="ghost" size="icon" icon={ChevronRight} onClick={() => setWeekStart((w) => addWeeks(w, 1))} />
      </div>
    </Card>
  )
}

function Timeline({ day, data, onAdd, onEdit, onToggle, onDelete }) {
  const navigate = useNavigate()
  const items = useMemo(
    () =>
      [
        ...data.sessions.map((s) => ({ ...s, kind: 'session' })),
        ...data.events.map((e) => ({ ...e, kind: 'event' })),
      ].sort((a, b) => parseISO(a.start_at) - parseISO(b.start_at)),
    [data],
  )
  const now = new Date()
  const nowIndex = isToday(day) ? items.findIndex((i) => parseISO(i.start_at) > now) : -2

  return (
    <Card>
      <CardHeader
        title="Расписание дня"
        description={`${data.sessions.length} ${pluralize(data.sessions.length, ['тренировка', 'тренировки', 'тренировок'])} в клубе · ${data.events.length} ${pluralize(data.events.length, ['личное дело', 'личных дела', 'личных дел'])}`}
        action={<Button size="sm" icon={Plus} onClick={() => onAdd()}>Добавить</Button>}
      />
      <div className="px-5 pb-5">
        {items.length === 0 && (
          <EmptyState title="Свободный день" description="Добавьте учёбу, восстановление или свою тренировку" action={<Button size="sm" variant="secondary" icon={Plus} onClick={() => onAdd()}>Запланировать</Button>} />
        )}
        <Stagger className="relative space-y-3 before:absolute before:top-2 before:bottom-2 before:left-[59px] before:w-px before:bg-slate-200">
          {items.map((it, idx) => {
            const isSession = it.kind === 'session'
            const cat = CATEGORIES[it.category] || CATEGORIES.other
            const color = isSession ? it.color : cat.color
            const past = parseISO(it.end_at) < now
            return (
              <div key={`${it.kind}-${it.id}`}>
                {idx === nowIndex && (
                  <div className="relative my-2 flex items-center gap-2 pl-[52px]">
                    <motion.span animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 1.6, repeat: Infinity }} className="z-[1] size-3 rounded-full bg-rose-500 ring-4 ring-rose-100" />
                    <span className="text-xs font-semibold text-rose-600">Сейчас {fmtTime(now)}</span>
                  </div>
                )}
                <StaggerItem className="group relative flex gap-4">
                  <div className="w-11 shrink-0 pt-2.5 text-right">
                    <p className="text-sm font-bold text-slate-900 tabular-nums">{fmtTime(it.start_at)}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">{fmtTime(it.end_at)}</p>
                  </div>
                  <span className="z-[1] mt-3.5 size-2.5 shrink-0 rounded-full ring-4 ring-white" style={{ background: color }} />
                  <motion.div
                    whileHover={{ x: 3 }}
                    transition={SPRING}
                    className={clsx('min-w-0 flex-1 rounded-2xl border p-3.5 transition-shadow hover:shadow-card', past && !isSession && it.done ? 'opacity-60' : '')}
                    style={{ borderColor: `${color}33`, background: `linear-gradient(135deg, ${color}12, ${color}05)` }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold tracking-wide uppercase" style={{ color }}>
                          {isSession ? `🏟️ ${it.direction || 'Тренировка в клубе'}` : `${cat.emoji} ${cat.label}`}
                        </p>
                        <p className={clsx('mt-0.5 font-semibold text-slate-900', !isSession && it.done && 'line-through decoration-2')}>{it.title}</p>
                        {isSession && (
                          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                            {it.coach && <span className="flex items-center gap-1"><User className="size-3.5" /> {it.coach}</span>}
                            {it.hall && <span className="flex items-center gap-1"><MapPin className="size-3.5" /> {it.hall}</span>}
                          </div>
                        )}
                        {it.note && <p className="mt-1 text-xs text-slate-500">{it.note}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isSession && it.coach_user_id && (
                          <Button size="icon-sm" variant="ghost" icon={MessageCircle} title="Написать тренеру" onClick={() => navigate(`/chat?user=${it.coach_user_id}`)} />
                        )}
                        {!isSession && (
                          <>
                            <motion.button
                              whileTap={{ scale: 0.85 }}
                              onClick={() => onToggle(it)}
                              className={clsx('flex size-7 cursor-pointer items-center justify-center rounded-full border-2 transition-colors', it.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 text-transparent hover:border-emerald-400')}
                            >
                              <Check className="size-4" strokeWidth={3} />
                            </motion.button>
                            <span className="hidden gap-1 group-hover:flex">
                              <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => onEdit(it)} />
                              <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => onDelete(it)} />
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </motion.div>
                </StaggerItem>
              </div>
            )
          })}
        </Stagger>
      </div>
    </Card>
  )
}

function CheckRow({ checked, onClick, title, meta, color = '#6366f1' }) {
  return (
    <motion.button layout whileTap={{ scale: 0.98 }} onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-50">
      <motion.span
        animate={checked ? { scale: [1, 1.25, 1], backgroundColor: color, borderColor: color } : { scale: 1, backgroundColor: '#ffffff', borderColor: '#cbd5e1' }}
        transition={{ duration: 0.3 }}
        className="flex size-5.5 shrink-0 items-center justify-center rounded-md border-2"
      >
        <AnimatePresence>
          {checked && (
            <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}>
              <Check className="size-3.5 text-white" strokeWidth={3.5} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>
      <span className={clsx('min-w-0 flex-1 truncate text-sm transition-colors', checked ? 'text-slate-400 line-through' : 'font-medium text-slate-800')}>{title}</span>
      {meta && <span className="shrink-0 text-xs text-slate-400">{meta}</span>}
    </motion.button>
  )
}

function WaterTracker({ value, target, onChange }) {
  const glasses = Math.max(8, Math.ceil(target / GLASS))
  const filled = Math.round(value / GLASS)
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Droplet className="size-4 text-sky-500" /> Вода</p>
          <p className="mt-0.5 text-xs text-slate-500">цель {(target / 1000).toFixed(1)} л</p>
        </div>
        <p className="text-2xl font-bold text-sky-600 tabular-nums">{num(value / 1000, 2)}<span className="text-sm font-medium text-slate-400"> л</span></p>
      </div>
      <div className="mt-4 grid grid-cols-8 gap-1.5">
        {Array.from({ length: glasses }).map((_, i) => {
          const full = i < filled
          return (
            <motion.button
              key={i}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.88 }}
              onClick={() => onChange(full && i === filled - 1 ? i * GLASS : (i + 1) * GLASS)}
              title={`${(i + 1) * GLASS} мл`}
              className="relative h-10 cursor-pointer overflow-hidden rounded-b-lg rounded-t-sm border-2 border-sky-200 bg-sky-50/40"
            >
              <motion.span
                className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-sky-500 to-sky-300"
                initial={false}
                animate={{ height: full ? '100%' : '0%' }}
                transition={{ duration: 0.45, ease: EASE_OUT, delay: full ? (i - Math.max(0, filled - 3)) * 0.04 : 0 }}
              />
            </motion.button>
          )
        })}
      </div>
    </Card>
  )
}

function WellnessCard({ log, onSave, history }) {
  const [weight, setWeight] = useState(log.weight ?? '')
  const [note, setNote] = useState(log.note ?? '')
  const timer = useRef(null)
  useEffect(() => {
    setWeight(log.weight ?? '')
    setNote(log.note ?? '')
  }, [log.log_date, log.weight, log.note])

  const debounced = (patch) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onSave(patch), 700)
  }
  const weights = history.filter((h) => h.weight).map((h) => ({ date: h.log_date, weight: h.weight }))

  return (
    <Card className="p-5">
      <p className="text-sm font-semibold text-slate-900">Самочувствие</p>
      <div className="mt-3 flex justify-between">
        {MOODS.map((m, i) => (
          <motion.button
            key={m}
            whileHover={{ scale: 1.2, rotate: -6 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => onSave({ mood: i + 1 })}
            className={clsx('cursor-pointer rounded-xl p-1.5 text-2xl transition-all', log.mood === i + 1 ? 'bg-amber-50 ring-2 ring-amber-300' : 'opacity-50 grayscale hover:opacity-100 hover:grayscale-0')}
          >
            {m}
          </motion.button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-violet-50/70 p-3">
          <p className="flex items-center gap-1.5 text-xs text-violet-700"><Moon className="size-3.5" /> Сон</p>
          <div className="mt-1 flex items-center gap-1">
            <button onClick={() => onSave({ sleep_hours: Math.max(0, (log.sleep_hours || 8) - 0.5) })} className="size-6 cursor-pointer rounded-md bg-white text-sm font-bold text-violet-600 shadow-xs">−</button>
            <span className="flex-1 text-center text-lg font-bold text-slate-900 tabular-nums">{log.sleep_hours ?? '—'}</span>
            <button onClick={() => onSave({ sleep_hours: Math.min(24, (log.sleep_hours || 7.5) + 0.5) })} className="size-6 cursor-pointer rounded-md bg-white text-sm font-bold text-violet-600 shadow-xs">+</button>
          </div>
        </div>
        <div className="rounded-xl bg-emerald-50/70 p-3">
          <p className="flex items-center gap-1.5 text-xs text-emerald-700"><Scale className="size-3.5" /> Вес, кг</p>
          <input
            type="number"
            step="0.1"
            value={weight}
            onChange={(e) => {
              setWeight(e.target.value)
              debounced({ weight: e.target.value === '' ? null : Number(e.target.value) })
            }}
            className="mt-1 w-full bg-transparent text-center text-lg font-bold text-slate-900 outline-none"
            placeholder="—"
          />
        </div>
      </div>
      {weights.length > 1 && (
        <div className="mt-3 h-20">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={weights} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
              <YAxis hide domain={['dataMin - 0.5', 'dataMax + 0.5']} />
              <Tooltip content={<ChartTooltip labelFormatter={(_, p) => fmtDate(p?.[0]?.payload?.date)} formatter={(v) => `${num(v, 1)} кг`} />} />
              <Line type="monotone" dataKey="weight" name="Вес" stroke={CHART.series1} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <textarea
        value={note}
        onChange={(e) => {
          setNote(e.target.value)
          debounced({ note: e.target.value })
        }}
        rows={2}
        placeholder="Заметка о дне: как прошла тренировка, что болит…"
        className="input mt-3 resize-none text-[13px]"
      />
    </Card>
  )
}

export default function MyDay() {
  const qc = useQueryClient()
  const { athlete, picker, isLoading: loadingAthlete } = useAthletePicker()
  const [day, setDay] = useState(new Date())
  const [modal, setModal] = useState(null)
  const dayIso = isoDate(day)
  const params = { day: dayIso, athlete_id: athlete?.id }
  const queryKey = ['my-day', dayIso, athlete?.id]
  const { data, isLoading } = useApi('my-day', athlete ? '/me/day' : null, params, { queryKey })
  const { data: history = [] } = useApi('my-day', athlete ? '/me/logs' : null, { days: 30, athlete_id: athlete?.id }, { queryKey: ['my-day', 'logs', athlete?.id] })

  const saveLog = async (patch) => {
    qc.setQueryData(queryKey, (old) => (old ? { ...old, log: { ...old.log, ...patch } } : old))
    try {
      await api.put('/me/day/log', { log_date: dayIso, athlete_id: athlete.id, ...patch })
      if ('weight' in patch) qc.invalidateQueries({ queryKey: ['my-day', 'logs'] })
    } catch (e) {
      toast.error(errorMessage(e))
      qc.invalidateQueries({ queryKey })
    }
  }
  const toggleKey = (key) => {
    const done = new Set(data.log.completed)
    if (done.has(key)) done.delete(key)
    else done.add(key)
    saveLog({ completed: [...done] })
  }

  const inv = ['my-day', 'my-week']
  const createEvent = useApiMutation((b) => api.post('/me/events', b), { invalidate: inv, success: 'Добавлено в план', onSuccess: () => setModal(null) })
  const updateEvent = useApiMutation(({ id, ...b }) => api.patch(`/me/events/${id}`, b), { invalidate: inv, onSuccess: () => setModal(null) })
  const deleteEvent = useApiMutation((id) => api.delete(`/me/events/${id}`), { invalidate: inv, success: 'Удалено' })

  if (loadingAthlete) return <Spinner />
  if (!athlete) return <EmptyState title="Профиль спортсмена не найден" />

  const checklist = data
    ? [
        ...data.workouts.flatMap((w) => w.day.exercises.map((_, i) => `w:${w.plan_id}:${i}`)),
        ...data.nutrition.flatMap((p) => p.meals.map((_, i) => `m:${p.id}:${i}`)),
      ]
    : []
  const doneCount = data ? checklist.filter((k) => data.log.completed.includes(k)).length + data.events.filter((e) => e.done).length : 0
  const totalCount = checklist.length + (data?.events.length || 0)
  const eatenKcal = data ? data.nutrition.reduce((sum, p) => sum + p.meals.reduce((s, m, i) => s + (data.log.completed.includes(`m:${p.id}:${i}`) ? mealTotals(m).kcal : 0), 0), 0) : 0
  const kcalTarget = data?.nutrition[0]?.calories
  const waterTarget = data?.nutrition[0]?.water_ml || 2000

  const submitEvent = (v) => {
    const body = {
      title: v.title,
      category: v.category,
      note: v.note,
      start_at: `${dayIso}T${v.start}:00`,
      end_at: `${dayIso}T${v.end}:00`,
      athlete_id: athlete.id,
    }
    if (modal?.id) updateEvent.mutate({ id: modal.id, ...body })
    else createEvent.mutate(body)
  }

  return (
    <div>
      <PageHeader title={isToday(day) ? 'Мой день' : format(day, 'EEEE, d MMMM', { locale: dateLocale() })} description={isToday(day) ? format(day, 'EEEE, d MMMM', { locale: dateLocale() }) : 'План на выбранный день'}>
        {picker}
      </PageHeader>
      <WeekStrip selected={day} onSelect={setDay} athleteId={athlete.id} />
      <HelpBanner id="myday" title="Ваш личный план на день" steps={['Выберите день вверху — увидите тренировки клуба и свои дела', 'Нажмите «Добавить», чтобы запланировать учёбу, отдых или свою тренировку', 'Отмечайте упражнения и приёмы пищи галочками, нажимайте на стаканы воды']} />

      {isLoading || !data ? (
        <Spinner />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div key={dayIso} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
            <div className="space-y-6">
              <Timeline
                day={day}
                data={data}
                onAdd={() => setModal({ start: '17:00', end: '18:00', category: 'workout' })}
                onEdit={(e) => setModal({ ...e, start: fmtTime(e.start_at), end: fmtTime(e.end_at) })}
                onToggle={(e) => updateEvent.mutate({ id: e.id, done: !e.done })}
                onDelete={(e) => deleteEvent.mutate(e.id)}
              />

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader title="🏋️ Тренировка по плану" description={data.workouts.length ? data.workouts.map((w) => w.day.title).join(' · ') : 'Сегодня по программе отдых'} />
                  <div className="px-3 pb-4">
                    {data.workouts.length === 0 && <p className="px-2 pb-2 text-sm text-slate-400">Восстанавливайтесь 💆 — растяжка и сон тоже часть тренировки.</p>}
                    {data.workouts.map((w) =>
                      w.day.exercises.map((e, i) => (
                        <CheckRow
                          key={`${w.plan_id}-${i}`}
                          checked={data.log.completed.includes(`w:${w.plan_id}:${i}`)}
                          onClick={() => toggleKey(`w:${w.plan_id}:${i}`)}
                          title={e.name}
                          meta={[e.sets && `${e.sets}×${e.reps || ''}`, !e.sets && e.reps, e.weight].filter(Boolean).join(' · ')}
                        />
                      )),
                    )}
                    {data.workouts.map((w) => (
                      <Link
                        key={`go-${w.plan_id}`}
                        to={`/workout?plan=${w.plan_id}&day=${w.day.weekday}`}
                        className="mx-2 mt-3 flex items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700"
                      >
                        <Play className="size-4 fill-current" /> {data.workouts.length > 1 ? `Начать: ${w.day.title}` : 'Начать тренировку с таймером'}
                      </Link>
                    ))}
                  </div>
                </Card>
                <Card>
                  <CardHeader title="🥗 Питание" description={kcalTarget ? `Съедено ${num(eatenKcal)} из ${kcalTarget} ккал` : 'Отмечайте приёмы пищи'} />
                  <div className="px-3 pb-4">
                    {data.nutrition.length === 0 && <p className="px-2 pb-2 text-sm text-slate-400">План питания не назначен</p>}
                    {data.nutrition.map((p) =>
                      p.meals.map((m, i) => (
                        <CheckRow
                          key={`${p.id}-${i}`}
                          color="#f97316"
                          checked={data.log.completed.includes(`m:${p.id}:${i}`)}
                          onClick={() => toggleKey(`m:${p.id}:${i}`)}
                          title={`${m.time ? `${m.time} · ` : ''}${m.name}`}
                          meta={`${num(mealTotals(m).kcal)} ккал`}
                        />
                      )),
                    )}
                  </div>
                </Card>
              </div>
            </div>

            <div className="space-y-6">
              <Card className="relative overflow-hidden p-5">
                <div className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-brand-200/40 blur-3xl" />
                <div className="relative flex items-center gap-5">
                  <ProgressRing value={doneCount} max={totalCount || 1} size={96} stroke={9} color="#6366f1">
                    <div className="text-center">
                      <p className="text-xl font-bold text-slate-900">{totalCount ? Math.round((doneCount / totalCount) * 100) : 0}%</p>
                    </div>
                  </ProgressRing>
                  <div>
                    <p className="font-semibold text-slate-900">Прогресс дня</p>
                    <p className="mt-0.5 text-sm text-slate-500">Выполнено {doneCount} из {totalCount}</p>
                    {kcalTarget ? (
                      <div className="mt-2 flex items-center gap-2">
                        <ProgressRing value={eatenKcal} max={kcalTarget} size={30} stroke={4} color="#f97316" />
                        <span className="text-xs text-slate-600">{num(eatenKcal)} / {kcalTarget} ккал</span>
                      </div>
                    ) : null}
                  </div>
                </div>
                {totalCount > 0 && doneCount === totalCount && (
                  <motion.p initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="relative mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-700">
                    🎉 Всё выполнено — отличная работа!
                  </motion.p>
                )}
              </Card>
              <WaterTracker value={data.log.water_ml || 0} target={waterTarget} onChange={(v) => saveLog({ water_ml: v })} />
              <WellnessCard log={data.log} onSave={saveLog} history={history} />
            </div>
          </motion.div>
        </AnimatePresence>
      )}

      <FormModal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.id ? 'Изменить дело' : 'Новое дело в плане'}
        description={fmtDate(day, 'EEEE, d MMMM')}
        size="sm"
        fields={[
          { name: 'title', label: 'Что делаем', required: true, span: 2, placeholder: 'Растяжка, школа, бассейн…' },
          { name: 'category', label: 'Категория', type: 'select', required: true, span: 2, options: Object.entries(CATEGORIES).map(([value, c]) => ({ value, label: `${c.emoji} ${c.label}` })) },
          { name: 'start', label: 'Начало', type: 'time', required: true },
          { name: 'end', label: 'Конец', type: 'time', required: true },
          { name: 'note', label: 'Заметка', type: 'textarea' },
        ]}
        initialValues={modal || undefined}
        onSubmit={submitEvent}
        loading={createEvent.isPending || updateEvent.isPending}
      />
    </div>
  )
}
