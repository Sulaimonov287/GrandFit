import clsx from 'clsx'
import { CalendarPlus, Check, ChevronRight, ClipboardCheck, CreditCard, MessagesSquare, QrCode, Rocket, UserPlus, UsersRound, BarChart3 } from 'lucide-react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { EASE_OUT, Stagger, StaggerItem } from './motion'
import { Card, Progress } from './ui'

const ADMIN_ACTIONS = [
  { to: '/athletes?new=1', icon: UserPlus, title: 'Добавить спортсмена', text: 'Новый клиент в клуб', color: 'from-brand-500 to-violet-500' },
  { to: '/subscriptions?sell=1', icon: CreditCard, title: 'Продать абонемент', text: 'Оформить и принять оплату', color: 'from-emerald-500 to-teal-500' },
  { to: '/attendance', icon: QrCode, title: 'Отметить посещение', text: 'QR-код или список группы', color: 'from-amber-500 to-orange-500' },
  { to: '/schedule?new=1', icon: CalendarPlus, title: 'Создать занятие', text: 'Добавить в расписание', color: 'from-sky-500 to-cyan-500' },
  { to: '/messages', icon: MessagesSquare, title: 'Сделать рассылку', text: 'В приложение и на email', color: 'from-fuchsia-500 to-pink-500' },
]
const COACH_ACTIONS = [
  { to: '/attendance', icon: ClipboardCheck, title: 'Отметить группу', text: 'Кто пришёл на занятие', color: 'from-amber-500 to-orange-500' },
  { to: '/schedule', icon: CalendarPlus, title: 'Моё расписание', text: 'Занятия на неделю', color: 'from-sky-500 to-cyan-500' },
  { to: '/groups', icon: UsersRound, title: 'Мои группы', text: 'Составы и спортсмены', color: 'from-brand-500 to-violet-500' },
  { to: '/stats', icon: BarChart3, title: 'Внести статистику', text: 'Результаты спортсменов', color: 'from-emerald-500 to-teal-500' },
  { to: '/chat', icon: MessagesSquare, title: 'Сообщения', text: 'Спортсмены и родители', color: 'from-fuchsia-500 to-pink-500' },
]

export function QuickActions() {
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const actions = isAdmin ? ADMIN_ACTIONS : COACH_ACTIONS
  return (
    <div>
      <p className="mb-3 text-sm font-semibold text-slate-500">Быстрые действия</p>
      <Stagger className="grid grid-cols-2 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 md:grid-cols-3 xl:grid-cols-5" step={0.05}>
        {actions.map((a) => (
          <StaggerItem
            as="button"
            key={a.to}
            onClick={() => navigate(a.to)}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
            className="card group flex cursor-pointer flex-col items-start gap-2.5 p-3.5 text-left transition-shadow hover:shadow-pop sm:flex-row sm:items-center sm:gap-3 sm:p-4"
          >
            <span className={clsx('flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 sm:size-11', a.color)}>
              <a.icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold text-slate-900">{a.title}</span>
              <span className="mt-0.5 line-clamp-2 text-xs text-slate-500 sm:block sm:truncate">{a.text}</span>
            </span>
          </StaggerItem>
        ))}
      </Stagger>
    </div>
  )
}

/** Setup checklist for a fresh club. Completes itself from real data and hides when everything is done. */
export function StartChecklist({ athletesCount = 0 }) {
  const navigate = useNavigate()
  const refs = useRefs()
  const { data: club } = useApi('club', '/club')
  const { data: tariffs = [] } = useApi('tariffs', '/tariffs')

  const steps = [
    { done: !!(club?.phone || club?.description), title: 'Заполните профиль клуба', hint: 'Телефон и описание для клиентов', to: '/settings' },
    { done: refs.branches.length > 0, title: 'Добавьте филиал', hint: 'Адрес и часы работы', to: '/settings' },
    { done: refs.directions.length > 0, title: 'Создайте направление', hint: 'Бокс, футбол, йога…', to: '/settings' },
    { done: refs.halls.length > 0, title: 'Добавьте зал', hint: 'Где проходят занятия', to: '/settings' },
    { done: refs.coaches.length > 0, title: 'Добавьте тренера', hint: 'И создайте ему аккаунт', to: '/coaches' },
    { done: refs.groups.length > 0, title: 'Создайте группу', hint: 'И её расписание', to: '/groups' },
    { done: tariffs.length > 0, title: 'Настройте тариф', hint: 'Цена и количество занятий', to: '/subscriptions' },
    { done: athletesCount > 0, title: 'Добавьте спортсмена', hint: 'Первый клиент клуба', to: '/athletes?new=1' },
  ]
  const done = steps.filter((s) => s.done).length
  if (!club || refs.loading || done === steps.length) return null
  const next = steps.find((s) => !s.done)

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
      <Card className="relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -top-20 -right-20 size-56 rounded-full bg-brand-200/40 blur-3xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4 lg:w-80">
            <div className="gradient-brand flex size-12 items-center justify-center rounded-2xl text-white shadow-lg shadow-brand-500/30">
              <Rocket className="size-6" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-slate-900">Первые шаги</p>
              <p className="text-sm text-slate-500">Готово {done} из {steps.length}</p>
              <Progress value={done} max={steps.length} className="mt-2" />
            </div>
          </div>
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {steps.map((s) => (
              <button
                key={s.title}
                onClick={() => navigate(s.to)}
                className={clsx(
                  'group flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition',
                  s.done ? 'border-transparent bg-emerald-50' : s === next ? 'border-brand-300 bg-brand-50 ring-4 ring-brand-100' : 'border-slate-200 hover:border-slate-300',
                )}
              >
                <span className={clsx('flex size-5 shrink-0 items-center justify-center rounded-full', s.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300')}>
                  {s.done && <Check className="size-3" strokeWidth={3.5} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={clsx('block truncate text-[13px] font-medium', s.done ? 'text-emerald-700 line-through decoration-emerald-400' : 'text-slate-800')}>{s.title}</span>
                  {!s.done && <span className="block truncate text-[11px] text-slate-500">{s.hint}</span>}
                </span>
                {!s.done && <ChevronRight className="size-4 text-slate-400 transition group-hover:translate-x-0.5" />}
              </button>
            ))}
          </div>
        </div>
      </Card>
    </motion.div>
  )
}
