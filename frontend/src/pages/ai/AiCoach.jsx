import clsx from 'clsx'
import {
  Apple,
  Bot,
  Check,
  Dumbbell,
  Flame,
  HeartPulse,
  Leaf,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  TriangleAlert,
  Users,
  UserRound,
  Zap,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { EASE_OUT } from '@/components/motion'
import { Badge, Button, Card, Checkbox, Field, Input, PageHeader, Segmented, Select, Skeleton, Tabs, Textarea } from '@/components/ui'
import { WEEKDAYS } from '@/lib/constants'
import { useAthletePicker } from '@/pages/cabinet/useAthletePicker'
import { NutritionPlanView, TrainingPlanView } from '@/pages/plans/planUi'

const GOALS = [
  { value: 'lose', label: 'Сбросить вес', icon: Flame, tone: 'from-orange-500 to-rose-500' },
  { value: 'gain', label: 'Набрать массу', icon: Dumbbell, tone: 'from-brand-500 to-violet-500' },
  { value: 'maintain', label: 'Держать форму', icon: Scale, tone: 'from-sky-500 to-cyan-500' },
  { value: 'strength', label: 'Сила', icon: Zap, tone: 'from-amber-500 to-orange-500' },
  { value: 'endurance', label: 'Выносливость', icon: HeartPulse, tone: 'from-rose-500 to-pink-500' },
  { value: 'health', label: 'Здоровье', icon: Leaf, tone: 'from-emerald-500 to-teal-500' },
]

const FOCUS = [
  ['legs', 'День ног'],
  ['push', 'Грудь + трицепс'],
  ['pull', 'Спина + бицепс'],
  ['shoulders', 'Плечи'],
  ['arms', 'Руки'],
  ['full_body', 'Всё тело'],
  ['core', 'Пресс'],
  ['conditioning', 'ОФП / физика'],
  ['cardio', 'Кардио'],
  ['technique', 'Техника'],
  ['stretching', 'Растяжка'],
]

const today = (new Date().getDay() + 6) % 7

function Chip({ active, onClick, children, className }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium ring-1 transition active:scale-[0.97]',
        active ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-200 hover:ring-slate-300',
        className,
      )}
    >
      {active && <Check className="size-3.5" strokeWidth={3} />}
      {children}
    </button>
  )
}

function Section({ title, children }) {
  return (
    <div className="space-y-2.5">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</p>
      {children}
    </div>
  )
}

const num = (v) => (v === '' || v == null ? null : Number(v))

export default function AiCoach() {
  const { isStaff, isHome } = useAuth()
  const { data: status } = useApi('ai-coach', '/ai-coach/status')
  const member = useAthletePicker()
  const { groupOptions } = useRefs()
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: isStaff })

  const [target, setTarget] = useState('athlete') // staff: athlete | group
  const [athleteId, setAthleteId] = useState('')
  const [groupId, setGroupId] = useState('')
  const [form, setForm] = useState(() => ({
    kind: isStaff ? 'training' : 'both',
    goal: 'lose',
    sex: '',
    age: '',
    weight_kg: '',
    height_cm: '',
    activity: 'medium',
    scope: isStaff ? 'day' : 'week',
    days_per_week: 3,
    weekday: today,
    focus: isStaff ? ['legs'] : [],
    level: 'beginner',
    duration_min: 60,
    equipment: isHome ? 'home' : 'gym',
    meals_per_day: 4,
    restrictions: '',
    wish: '',
  }))
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const [result, setResult] = useState(null)
  const [variant, setVariant] = useState(0)
  const [tab, setTab] = useState('training')
  const [replace, setReplace] = useState(true)
  const [saved, setSaved] = useState(false)

  const subjectId = isStaff ? (target === 'athlete' ? athleteId : '') : member.athlete?.id
  const { data: profile } = useApi('ai-coach-profile', subjectId ? '/ai-coach/profile' : null, { athlete_id: subjectId })
  useEffect(() => {
    if (!profile) return
    setForm((f) => ({ ...f, sex: profile.sex || f.sex, age: profile.age ?? f.age, weight_kg: profile.weight_kg ?? f.weight_kg }))
  }, [profile])

  const generate = useApiMutation((v) => api.post('/ai-coach/generate', v), {
    onSuccess: (data) => {
      setResult(data)
      setSaved(false)
      setTab(data.training ? 'training' : 'nutrition')
      if (window.innerWidth < 1024) setTimeout(() => document.getElementById('ai-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    },
  })
  const run = (nextVariant = 0) => {
    setVariant(nextVariant)
    generate.mutate({
      ...form,
      athlete_id: subjectId ? Number(subjectId) : null,
      sex: form.sex || null,
      age: num(form.age),
      weight_kg: num(form.weight_kg),
      height_cm: num(form.height_cm),
      restrictions: form.restrictions || null,
      wish: form.wish || null,
      variant: nextVariant,
    })
  }

  const save = useApiMutation(
    () =>
      api.post('/ai-coach/save', {
        athlete_id: target === 'group' && isStaff ? null : subjectId ? Number(subjectId) : null,
        group_id: target === 'group' && isStaff ? Number(groupId) : null,
        training: result.training,
        nutrition: result.nutrition,
        deactivate_old: replace,
      }),
    {
      invalidate: ['plans', 'my-day'],
      success: (r) => (r.group ? `План назначен группе «${r.group}» (${r.athletes} чел.)` : 'План сохранён'),
      onSuccess: () => setSaved(true),
    },
  )

  const needTarget = isStaff && (target === 'athlete' ? !athleteId : !groupId)
  const showTraining = form.kind !== 'nutrition'
  const showNutrition = form.kind !== 'training'
  const toggleFocus = (f) => set({ focus: form.focus.includes(f) ? form.focus.filter((x) => x !== f) : [...form.focus, f].slice(-3) })
  const plansLink = isStaff ? '/plans' : '/my-plans'

  return (
    <div>
      <PageHeader
        title={isStaff ? 'AI-ассистент тренера' : 'AI-тренер'}
        description={isStaff ? 'Составит тренировку на день или программу для спортсмена и группы' : 'Персональный план тренировок и питания под вашу цель'}
      >
        {!isStaff && member.picker}
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* ------------------------------------------------ request form */}
        <Card className="space-y-6 p-4 sm:p-5 lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-lg shadow-brand-500/25">
              <Bot className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display font-bold text-slate-900">Что составить?</p>
              <p className="truncate text-xs text-slate-500">Движок: {status?.engine || '…'}</p>
            </div>
          </div>

          {isStaff && (
            <Section title="Для кого">
              <Segmented value={target} onChange={setTarget} options={[{ value: 'athlete', label: 'Спортсмену' }, { value: 'group', label: 'Группе' }]} />
              {target === 'athlete' ? (
                <Select value={athleteId} onChange={(e) => setAthleteId(e.target.value)} placeholder="Выберите спортсмена" options={athletes.map((a) => ({ value: a.id, label: a.full_name }))} />
              ) : (
                <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Выберите группу" options={groupOptions} />
              )}
            </Section>
          )}

          <Section title="План">
            <Segmented
              value={form.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: 'both', label: 'Всё вместе' },
                { value: 'training', label: 'Тренировки' },
                { value: 'nutrition', label: 'Питание' },
              ]}
            />
          </Section>

          <Section title="Цель">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {GOALS.map((g) => {
                const active = form.goal === g.value
                return (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => set({ goal: g.value })}
                    className={clsx(
                      'flex cursor-pointer items-center gap-2 rounded-xl p-2.5 text-left text-[13px] font-semibold ring-1 transition active:scale-[0.98]',
                      active ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-500' : 'bg-white text-slate-700 ring-slate-200 hover:ring-slate-300',
                    )}
                  >
                    <span className={clsx('flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white', g.tone)}>
                      <g.icon className="size-3.5" />
                    </span>
                    <span className="leading-tight">{g.label}</span>
                  </button>
                )
              })}
            </div>
          </Section>

          <Section title="Параметры">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Пол">
                <Select value={form.sex} onChange={(e) => set({ sex: e.target.value })} placeholder="—" options={[{ value: 'male', label: 'Мужской' }, { value: 'female', label: 'Женский' }]} />
              </Field>
              <Field label="Возраст">
                <Input type="number" inputMode="numeric" min={6} max={100} value={form.age} onChange={(e) => set({ age: e.target.value })} placeholder="лет" />
              </Field>
              <Field label="Вес, кг">
                <Input type="number" inputMode="decimal" min={20} max={300} value={form.weight_kg} onChange={(e) => set({ weight_kg: e.target.value })} placeholder="кг" />
              </Field>
              <Field label="Рост, см">
                <Input type="number" inputMode="numeric" min={100} max={250} value={form.height_cm} onChange={(e) => set({ height_cm: e.target.value })} placeholder="см" />
              </Field>
            </div>
            <Field label="Активность в течение дня">
              <Segmented value={form.activity} onChange={(activity) => set({ activity })} options={[{ value: 'low', label: 'Низкая' }, { value: 'medium', label: 'Средняя' }, { value: 'high', label: 'Высокая' }]} />
            </Field>
          </Section>

          {showTraining && (
            <Section title="Тренировки">
              <Segmented value={form.scope} onChange={(scope) => set({ scope })} options={[{ value: 'day', label: 'На один день' }, { value: 'week', label: 'Программа на неделю' }]} />
              {form.scope === 'day' ? (
                <>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((w, i) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => set({ weekday: i })}
                        className={clsx('cursor-pointer rounded-lg py-2 text-xs font-semibold transition', form.weekday === i ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">Какой сегодня день? Можно выбрать до 3 направлений.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FOCUS.map(([v, l]) => (
                      <Chip key={v} active={form.focus.includes(v)} onClick={() => toggleFocus(v)}>
                        {l}
                      </Chip>
                    ))}
                  </div>
                </>
              ) : (
                <Field label="Тренировок в неделю">
                  <div className="grid grid-cols-7 gap-1">
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => set({ days_per_week: n })}
                        className={clsx('cursor-pointer rounded-lg py-2 text-sm font-semibold transition', form.days_per_week === n ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </Field>
              )}
              <Field label="Уровень">
                <Segmented value={form.level} onChange={(level) => set({ level })} options={[{ value: 'beginner', label: 'Новичок' }, { value: 'intermediate', label: 'Средний' }, { value: 'advanced', label: 'Опытный' }]} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Длительность">
                  <Select value={form.duration_min} onChange={(e) => set({ duration_min: Number(e.target.value) })} options={[30, 45, 60, 75, 90, 120].map((m) => ({ value: m, label: `${m} мин` }))} />
                </Field>
                <Field label="Инвентарь">
                  <Select value={form.equipment} onChange={(e) => set({ equipment: e.target.value })} options={[{ value: 'gym', label: 'Зал' }, { value: 'home', label: 'Дом, гантели' }, { value: 'none', label: 'Без инвентаря' }]} />
                </Field>
              </div>
            </Section>
          )}

          {showNutrition && (
            <Section title="Питание">
              <Field label="Приёмов пищи в день">
                <Segmented value={form.meals_per_day} onChange={(meals_per_day) => set({ meals_per_day })} options={[3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))} />
              </Field>
              <Field label="Ограничения" hint="Аллергии, вегетарианство, без лактозы…">
                <Input value={form.restrictions} maxLength={300} onChange={(e) => set({ restrictions: e.target.value })} placeholder="Например: без орехов" />
              </Field>
            </Section>
          )}

          <Section title="Пожелание своими словами">
            <Textarea
              rows={3}
              maxLength={1000}
              value={form.wish}
              onChange={(e) => set({ wish: e.target.value })}
              placeholder={isStaff ? 'Например: сегодня день ног, у двоих спортсменов болит колено — без прыжков' : 'Например: хочу сбросить 5 кг к лету, тренируюсь вечером'}
            />
          </Section>

          <Button className="h-12 w-full text-[15px]" icon={Sparkles} loading={generate.isPending} disabled={needTarget} onClick={() => run(0)}>
            {generate.isPending ? 'AI составляет план…' : needTarget ? (target === 'group' ? 'Выберите группу' : 'Выберите спортсмена') : 'Составить план'}
          </Button>
        </Card>

        {/* ------------------------------------------------ result */}
        <div id="ai-result" className="min-w-0 scroll-mt-20">
          <AnimatePresence mode="wait">
            {generate.isPending ? (
              <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="space-y-4 p-5">
                  <div className="flex items-center gap-3">
                    <span className="relative flex size-10 items-center justify-center rounded-2xl bg-brand-50">
                      <Sparkles className="size-5 animate-pulse text-brand-600" />
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">Составляю план…</p>
                      <p className="text-xs text-slate-500">Считаю калории, подбираю упражнения и блюда</p>
                    </div>
                  </div>
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-xl" />
                  ))}
                </Card>
              </motion.div>
            ) : result ? (
              <motion.div key={`r-${variant}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }} className="space-y-4">
                <Card className="overflow-hidden">
                  <div className="bg-gradient-to-br from-night-950 to-brand-900 p-5 text-white">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={result.source === 'claude' ? 'violet' : 'sky'}>
                        {result.source === 'claude' ? <Sparkles className="size-3" /> : <Bot className="size-3" />}
                        {result.source_label}
                      </Badge>
                      {variant > 0 && <Badge tone="slate">Вариант {variant + 1}</Badge>}
                    </div>
                    <p className="mt-3 text-[15px] leading-relaxed text-white/90">{result.summary}</p>
                  </div>
                  {result.notice && (
                    <p className="flex items-start gap-2 border-b border-amber-100 bg-amber-50 px-5 py-3 text-xs text-amber-800">
                      <TriangleAlert className="mt-px size-4 shrink-0" />
                      {result.notice}
                    </p>
                  )}
                  {result.tips?.length > 0 && (
                    <ul className="space-y-2 p-5">
                      {result.tips.map((t, i) => (
                        <li key={i} className="flex gap-2.5 text-sm text-slate-700">
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-500" />
                          {t}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card className="p-4 sm:p-5">
                  {result.training && result.nutrition && (
                    <Tabs
                      className="-mx-4 mb-4 px-2 sm:-mx-5 sm:px-3"
                      value={tab}
                      onChange={setTab}
                      tabs={[
                        { value: 'training', label: 'Тренировки', icon: Dumbbell },
                        { value: 'nutrition', label: 'Питание', icon: Apple },
                      ]}
                    />
                  )}
                  {(() => {
                    const kind = result.training && (tab === 'training' || !result.nutrition) ? 'training' : 'nutrition'
                    const plan = result[kind]
                    return (
                      <div>
                        <div className="mb-4 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display text-lg font-bold text-slate-900">{plan.title}</p>
                            {plan.notes && <p className="mt-1 text-xs text-slate-500">{plan.notes}</p>}
                          </div>
                        </div>
                        {kind === 'training' ? <TrainingPlanView key={`t-${variant}`} plan={plan} /> : <NutritionPlanView plan={plan} />}
                      </div>
                    )
                  })()}
                </Card>

                <Card className="space-y-4 p-4 sm:p-5">
                  {saved ? (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="flex items-center gap-2 font-semibold text-emerald-700">
                        <span className="flex size-7 items-center justify-center rounded-full bg-emerald-100">
                          <Check className="size-4" strokeWidth={3} />
                        </span>
                        Сохранено
                      </p>
                      <Link to={plansLink} className="text-sm font-semibold text-brand-700 hover:underline">
                        Открыть и отредактировать →
                      </Link>
                    </div>
                  ) : (
                    <>
                      <Checkbox checked={replace} onChange={setReplace} label="Заменить текущие активные планы" description="Старые планы останутся в истории как неактивные" />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button className="h-11" icon={isStaff ? (target === 'group' ? Users : UserRound) : Save} loading={save.isPending} disabled={needTarget} onClick={() => save.mutate()}>
                          {isStaff ? (target === 'group' ? 'Назначить группе' : 'Назначить спортсмену') : 'Сохранить в мои планы'}
                        </Button>
                        <Button className="h-11" variant="secondary" icon={RefreshCw} disabled={generate.isPending} onClick={() => run(variant + 1)}>
                          Другой вариант
                        </Button>
                      </div>
                    </>
                  )}
                </Card>
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="relative overflow-hidden p-6 sm:p-8">
                  <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-brand-500/10 blur-3xl" />
                  <span className="relative flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-xl shadow-brand-500/30">
                    <Sparkles className="size-7" />
                  </span>
                  <h2 className="relative mt-5 font-display text-xl font-extrabold tracking-tight text-slate-900">
                    {isStaff ? 'Тренировка за 10 секунд' : 'Ваш личный тренер и нутрициолог'}
                  </h2>
                  <p className="relative mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
                    {isStaff
                      ? 'Выберите спортсмена или группу, отметьте, какой сегодня день — ноги, спина, ОФП, — и AI соберёт тренировку с подходами, повторами и отдыхом. Проверьте, поправьте и назначьте одной кнопкой.'
                      : 'Укажите цель — похудеть, набрать массу или стать сильнее. AI рассчитает калории и БЖУ, составит меню и программу тренировок. Понравится — сохраните, и план появится в «Моём дне».'}
                  </p>
                  <div className="relative mt-5 flex flex-wrap gap-2">
                    {(isStaff
                      ? [
                          ['Сегодня день ног', { kind: 'training', scope: 'day', focus: ['legs'], weekday: today }],
                          ['ОФП для группы', { kind: 'training', scope: 'day', focus: ['conditioning', 'core'], goal: 'endurance' }],
                          ['Программа на массу', { kind: 'both', scope: 'week', goal: 'gain', days_per_week: 4 }],
                        ]
                      : [
                          ['Хочу похудеть', { goal: 'lose', kind: 'both' }],
                          ['Хочу набрать массу', { goal: 'gain', kind: 'both' }],
                          ['Тренировки дома', { kind: 'training', scope: 'week', equipment: 'none' }],
                        ]
                    ).map(([label, patch]) => (
                      <Chip key={label} onClick={() => set(patch)}>
                        {label}
                      </Chip>
                    ))}
                  </div>
                  <p className="relative mt-6 text-xs text-slate-400">
                    План — рекомендация, а не медицинское назначение. При травмах и болезнях согласуйте нагрузку с врачом.
                  </p>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
