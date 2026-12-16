import { PushPrompt } from '@/pwa/push'
import { AlertCircle, CalendarClock, CreditCard, Target, Users, Wallet } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { axisProps, CHART, ChartTooltip } from '@/components/charts'
import { QuickActions, StartChecklist } from '@/components/GettingStarted'
import { TodayPulse } from '@/components/TodayPulse'
import { FadeIn, Stagger, StaggerItem } from '@/components/motion'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Skeleton, StatCard } from '@/components/ui'
import { fmtDate, fmtTime, money } from '@/lib/format'
import RevenueChart from './finance/RevenueChart'
import { motion } from 'motion/react'

export default function Dashboard() {
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const { data, isLoading } = useApi('dashboard', '/dashboard')
  const refs = useRefs()
  const k = data?.kpi


  return (
    <div className="space-y-6">
      <TodayPulse sessions={data?.today_sessions || []} kpi={k} />
      <PushPrompt />

      {isAdmin && <StartChecklist athletesCount={k?.athletes_active ?? 0} />}
      <QuickActions />

      {/* KPI */}
      <Stagger className={`grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 ${isAdmin ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`} step={0.07}>
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[132px] rounded-2xl" />)
        ) : (
          <>
            {isAdmin && (
              <StatCard
                label="Выручка за месяц"
                value={k.revenue_month}
                format={money}
                icon={Wallet}
                tone="brand"
                delta={k.revenue_delta}
                hint="к прошлому месяцу"
              />
            )}
            <StatCard
              label="Активные спортсмены"
              value={k.athletes_active}
              icon={Users}
              tone="green"
              hint={`+${k.new_athletes_month} новых в этом месяце`}
            />
            <StatCard
              label="Активные абонементы"
              value={k.active_subscriptions}
              icon={CreditCard}
              tone="violet"
              hint={`${data.expiring_subscriptions.length} заканчиваются за 7 дней`}
            />
            {isAdmin ? (
              <StatCard label="Долги клиентов" value={k.debt} format={money} icon={AlertCircle} tone="rose" hint="к оплате" />
            ) : (
              <StatCard label="Новые лиды" value={k.new_leads} icon={Target} tone="amber" hint="в работе" />
            )}
          </>
        )}
      </Stagger>

      <FadeIn delay={0.15} className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Attendance chart */}
        <Card className="xl:col-span-2">
          <CardHeader title="Посещаемость" description="Отметки за последние 14 дней" />
          <div className="h-[260px] px-2 pb-4">
            {isLoading ? (
              <Skeleton className="mx-4 h-full" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.attendance_chart} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="date" {...axisProps} tickFormatter={(d) => fmtDate(d, 'd MMM')} interval="preserveStartEnd" />
                  <YAxis {...axisProps} allowDecimals={false} width={40} />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    content={<ChartTooltip labelFormatter={(d) => fmtDate(d, 'EEEE, d MMM')} />}
                  />
                  <Bar dataKey="visits" name="Посещения" fill={CHART.series1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        {/* Directions */}
        <Card>
          <CardHeader title="Направления" description="Спортсменов в группах" />
          <div className="space-y-4 px-5 pb-5">
            {isLoading && <Skeleton className="h-40" />}
            {data?.by_direction.map((d) => {
              const max = Math.max(...data.by_direction.map((x) => x.athletes), 1)
              return (
                <div key={d.name}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <span className="size-2.5 rounded-full" style={{ background: d.color }} />
                      {d.name}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">{d.athletes}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: d.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(d.athletes / max) * 100}%` }}
                      transition={{ duration: 1, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
              )
            })}
            {k && (
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <p className="text-xs text-slate-500">Тренеров</p>
                  <p className="text-lg font-bold text-slate-900">{k.coaches}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Занятий сегодня</p>
                  <p className="text-lg font-bold text-slate-900">{k.sessions_today}</p>
                </div>
              </div>
            )}
          </div>
        </Card>
      </FadeIn>

      {isAdmin && (
        <FadeIn delay={0.25}>
          <RevenueChart />
        </FadeIn>
      )}

      <FadeIn delay={0.3} className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Today */}
        <Card>
          <CardHeader
            title="Сегодня в расписании"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/schedule')}>
                Всё расписание
              </Button>
            }
          />
          <Stagger className="px-3 pb-3" delay={0.35}>
            {data?.today_sessions.length === 0 && <EmptyState icon={CalendarClock} title="Сегодня занятий нет" />}
            {data?.today_sessions.map((s) => {
              const dir = refs.directionById[s.direction_id]
              const now = new Date()
              const live = new Date(s.start_at) <= now && new Date(s.end_at) >= now
              return (
                <StaggerItem
                  as="button"
                  key={s.id}
                  onClick={() => navigate(`/attendance?session=${s.id}`)}
                  className="flex w-full cursor-pointer items-center gap-4 rounded-xl px-3 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <div className="w-14 text-center">
                    <p className="text-sm font-bold text-slate-900">{fmtTime(s.start_at)}</p>
                    <p className="text-xs text-slate-400">{fmtTime(s.end_at)}</p>
                  </div>
                  <span className="h-10 w-1 rounded-full" style={{ background: dir?.color || '#cbd5e1' }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800">{s.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {refs.coachById[s.coach_id]?.full_name || 'Без тренера'} · {refs.hallById[s.hall_id]?.name || '—'}
                    </p>
                  </div>
                  {live ? (
                    <Badge tone="green" dot>
                      Идёт
                    </Badge>
                  ) : (
                    <span className="text-xs text-slate-500 tabular-nums">{s.attended_count} отм.</span>
                  )}
                </StaggerItem>
              )
            })}
          </Stagger>
        </Card>

        {/* Expiring */}
        <Card>
          <CardHeader
            title="Абонементы заканчиваются"
            description="В ближайшие 7 дней — время предложить продление"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate('/subscriptions')}>
                Все
              </Button>
            }
          />
          <Stagger className="px-3 pb-3" delay={0.35}>
            {data?.expiring_subscriptions.length === 0 && <EmptyState icon={CreditCard} title="Всё в порядке" />}
            {data?.expiring_subscriptions.map((s) => (
              <StaggerItem
                as="button"
                key={s.id}
                onClick={() => navigate(`/athletes/${s.athlete_id}`)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-50"
              >
                <Avatar name={s.athlete.full_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{s.athlete.full_name}</p>
                  <p className="truncate text-xs text-slate-500">{s.tariff.name}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-slate-700">до {fmtDate(s.end_date, 'd MMM')}</p>
                  {s.visits_left != null && <p className="text-xs text-slate-500">осталось {s.visits_left} зан.</p>}
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </Card>
      </FadeIn>
    </div>
  )
}
