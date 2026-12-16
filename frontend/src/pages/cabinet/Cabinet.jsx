import clsx from 'clsx'
import { CalendarDays, CreditCard, Flame, QrCode, ShoppingBag, Wallet } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { HelpBanner } from '@/components/HelpBanner'
import { PushPrompt } from '@/pwa/push'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { AthleteStats } from '@/components/AthleteStats'
import { Stagger } from '@/components/motion'
import { Avatar, Card, CardHeader, EmptyState, Progress, Spinner, StatCard, StatusBadge, Tabs, ScrollRow } from '@/components/ui'
import { SUB_STATUS } from '@/lib/constants'
import { MyGroups } from './MyGroups'
import { OnlinePay } from './OnlinePay'
import { MyOrders } from '@/pages/market/MyOrders'
import { fmtDate, fmtTime, money, shortDay } from '@/lib/format'

function AthleteView({ data }) {
  const [params] = useSearchParams()
  const returnedPayment = params.get('payment')
  const [tab, setTab] = useState(returnedPayment ? 'pay' : 'overview')
  const a = data.athlete
  const main = data.subscriptions[0]

  return (
    <div className="space-y-6">
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Осталось занятий" value={main ? (main.visits_left ?? '∞') : '—'} icon={CreditCard} tone="brand" hint={main ? `до ${fmtDate(main.end_date, 'd MMM')}` : 'нет абонемента'} />
        <StatCard label="Посещений в месяце" value={data.visits_this_month} icon={Flame} tone="amber" hint={`всего ${data.visits_total}`} />
        <StatCard label="Ближайшие занятия" value={data.upcoming_sessions.length} icon={CalendarDays} tone="green" hint="в расписании" />
        <StatCard label="К оплате" value={data.debt} format={money} icon={Wallet} tone={data.debt > 0 ? 'rose' : 'green'} hint={data.debt > 0 ? 'можно оплатить онлайн' : 'долгов нет'} />
      </Stagger>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Обзор' },
          { value: 'groups', label: 'Мои группы и расписание' },
          { value: 'stats', label: 'Моя статистика' },
          { value: 'pay', label: 'Оплата онлайн', icon: CreditCard },
          { value: 'orders', label: 'Мои покупки', icon: ShoppingBag },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="flex flex-col items-center p-6 text-center">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
              <QrCode className="size-4 text-brand-600" /> Пропуск в клуб
            </div>
            <div className="rounded-2xl border-2 border-dashed border-brand-200 bg-white p-4">
              <QRCodeSVG value={`GF:${a.qr_token}`} size={200} level="M" />
            </div>
            <p className="mt-3 text-sm text-slate-500">Покажите код на рецепции или тренеру</p>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader title="Ближайшие тренировки" />
            <div className="px-3 pb-3">
              {data.upcoming_sessions.length === 0 && <EmptyState icon={CalendarDays} title="Нет запланированных занятий" />}
              {data.upcoming_sessions.map((s) => (
                <div key={s.id} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-slate-50">
                  <div className="w-28 shrink-0">
                    <p className="truncate text-xs font-medium text-slate-500 first-letter:uppercase">{shortDay(s.start_at)}</p>
                    <p className="font-bold text-slate-900 tabular-nums">{fmtTime(s.start_at)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800">{s.title}</p>
                    <p className="text-xs text-slate-500">до {fmtTime(s.end_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeader title="Мои абонементы" />
            <div className="grid grid-cols-1 gap-4 px-5 pb-5 md:grid-cols-2">
              {data.subscriptions.length === 0 && <p className="text-sm text-slate-400">Активных абонементов нет</p>}
              {data.subscriptions.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-slate-900">{s.tariff.name}</p>
                    <StatusBadge map={SUB_STATUS} value={s.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {fmtDate(s.start_date)} — {fmtDate(s.end_date)}
                  </p>
                  {s.visits_total != null && (
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="text-slate-500">Занятия</span>
                        <span className="font-medium">
                          {s.visits_left} / {s.visits_total}
                        </span>
                      </div>
                      <Progress value={s.visits_left} max={s.visits_total} />
                    </div>
                  )}
                  {s.debt > 0 && <p className="mt-2 text-sm font-medium text-rose-600">Долг: {money(s.debt)}</p>}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
      {tab === 'groups' && <MyGroups athleteId={a.id} />}
      {tab === 'stats' && <AthleteStats athleteId={a.id} />}
      {tab === 'pay' && <OnlinePay athleteId={a.id} highlight={returnedPayment} />}
      {tab === 'orders' && <MyOrders />}
    </div>
  )
}

export default function Cabinet() {
  const { user, role } = useAuth()
  const { data = [], isLoading } = useApi('cabinet', '/me/athletes')
  const [active, setActive] = useState(0)
  if (isLoading) return <Spinner />

  const current = data[active]
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {role === 'parent' ? 'Кабинет родителя' : `Привет, ${user.full_name.split(' ')[1] || user.full_name}!`}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{user.club?.name}</p>
      </div>
      <PushPrompt />
      <HelpBanner id="cabinet" title="Это ваш кабинет" steps={['QR-код — ваш пропуск: покажите его на рецепции', 'Во вкладке «Мои группы» — дни и часы тренировок и кнопка «Написать тренеру»', 'В меню «Мой день» — план, питание и самочувствие']} />

      {data.length === 0 && (
        <Card>
          <EmptyState title="Профиль спортсмена не привязан" description="Обратитесь к администратору клуба" />
        </Card>
      )}

      {data.length > 1 && (
        <ScrollRow className="flex gap-3">
          {data.map((d, i) => (
            <button
              key={d.athlete.id}
              onClick={() => setActive(i)}
              className={clsx(
                'flex shrink-0 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition',
                i === active ? 'border-brand-300 bg-white shadow-card ring-4 ring-brand-100' : 'border-slate-200 bg-white/60 hover:bg-white',
              )}
            >
              <Avatar name={d.athlete.full_name} size="sm" />
              <div className="text-left">
                <p className="text-sm font-semibold text-slate-900">{d.athlete.full_name}</p>
                <p className="text-xs text-slate-500">{d.visits_this_month} посещ. в месяце</p>
              </div>
            </button>
          ))}
        </ScrollRow>
      )}
      {current && <AthleteView key={current.athlete.id} data={current} />}
    </div>
  )
}
