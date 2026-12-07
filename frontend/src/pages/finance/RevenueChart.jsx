import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '@/api/hooks'
import { axisProps, CHART, ChartTooltip, Legend } from '@/components/charts'
import { Card, CardHeader, Skeleton } from '@/components/ui'
import { fmtDate, money } from '@/lib/format'

const monthLabel = (m) => fmtDate(`${m}-01`, 'LLL yy')

export default function RevenueChart({ months = 6 }) {
  const { data, isLoading } = useApi('finance', '/finance/monthly', { months })

  return (
    <Card>
      <CardHeader
        title="Доходы и расходы"
        description={`Последние ${months} месяцев`}
        action={
          <Legend
            items={[
              { label: 'Доходы', color: CHART.series1 },
              { label: 'Расходы', color: CHART.series2 },
            ]}
          />
        }
      />
      <div className="h-[280px] px-2 pb-4">
        {isLoading ? (
          <Skeleton className="mx-4 h-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gIncome" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART.series1} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={CHART.series1} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="month" {...axisProps} tickFormatter={monthLabel} />
              <YAxis {...axisProps} width={64} tickFormatter={(v) => money(v, { plain: true })} />
              <Tooltip
                cursor={{ stroke: CHART.axis, strokeDasharray: '4 4' }}
                content={<ChartTooltip formatter={(v) => money(v)} labelFormatter={monthLabel} />}
              />
              <Area
                type="monotone"
                dataKey="income"
                name="Доходы"
                stroke={CHART.series1}
                strokeWidth={2}
                fill="url(#gIncome)"
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
              />
              <Area
                type="monotone"
                dataKey="expenses"
                name="Расходы"
                stroke={CHART.series2}
                strokeWidth={2}
                fill="transparent"
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}
