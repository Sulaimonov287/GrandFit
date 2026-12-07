import { Activity, Building2, DollarSign, TrendingDown, Users } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '@/api/hooks'
import { axisProps, CHART, ChartTooltip } from '@/components/charts'
import { Card, CardHeader, DataTable, PageHeader, Spinner, StatCard } from '@/components/ui'
import { fmtDate } from '@/lib/format'

const usd = (v) => `$${new Intl.NumberFormat('en-US').format(v ?? 0)}`

export default function PlatformDashboard() {
  const { data, isLoading } = useApi('platform', '/platform/analytics')
  if (isLoading || !data) return <Spinner />

  return (
    <div className="space-y-6">
      <PageHeader title="Платформа GrandFit" description="SaaS-метрики по всем клубам" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 xl:grid-cols-5">
        <StatCard label="MRR" value={usd(data.mrr)} icon={DollarSign} tone="green" hint="ежемесячная выручка" />
        <StatCard label="ARR" value={usd(data.arr)} icon={Activity} tone="brand" hint="годовая выручка" />
        <StatCard label="Клубов" value={data.clubs_total} icon={Building2} tone="violet" hint={`${data.clubs_active} платят · ${data.clubs_trial} на триале`} />
        <StatCard label="Churn (30 дн.)" value={`${data.churn_rate}%`} icon={TrendingDown} tone="rose" hint={`${data.clubs_suspended} заблокировано`} />
        <StatCard label="Спортсменов" value={data.athletes_total} icon={Users} tone="sky" hint="на платформе" />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title="Рост клубов" description="Накопительно по месяцам" />
          <div className="h-[280px] px-2 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.growth} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="month" {...axisProps} tickFormatter={(m) => fmtDate(`${m}-01`, 'LLL yy')} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip labelFormatter={(m) => fmtDate(`${m}-01`, 'LLLL yyyy')} />} />
                <Bar dataKey="clubs" name="Клубов" fill={CHART.series1} radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="По тарифам" />
          <DataTable
            rowKey="plan"
            rows={data.by_plan}
            columns={[
              { key: 'plan', header: 'Тариф', render: (p) => <span className="font-medium text-slate-900">{p.plan}</span> },
              { key: 'clubs', header: 'Клубов', align: 'right' },
              { key: 'mrr', header: 'MRR', align: 'right', render: (p) => <b>{usd(p.mrr)}</b> },
            ]}
          />
        </Card>
      </div>
    </div>
  )
}
