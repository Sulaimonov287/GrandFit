import { ChartNoAxesCombined } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '@/api/hooks'
import { axisProps, CHART, ChartTooltip } from '@/components/charts'
import { Card, EmptyState, Select, Spinner } from '@/components/ui'
import { fmtDate, num } from '@/lib/format'

/** Per-athlete dynamic statistics: picks a metric template and charts every numeric metric. */
export function AthleteStats({ athleteId }) {
  const { data: templates = [] } = useApi('stats-templates', '/stats/templates')
  const { data: records = [] } = useApi('stats', '/stats/records', { athlete_id: athleteId })
  const used = useMemo(() => new Set(records.map((r) => r.template_id)), [records])
  const available = templates.filter((t) => used.has(t.id))
  const [picked, setPicked] = useState('')
  // derived: user's choice, or the first template that has records
  const templateId = picked || (available[0] ? String(available[0].id) : '')

  const { data: summary, isLoading } = useApi(
    'stats',
    templateId ? `/stats/athletes/${athleteId}/summary` : null,
    { template_id: templateId },
  )

  if (!available.length)
    return <EmptyState icon={ChartNoAxesCombined} title="Статистики пока нет" description="Тренер ещё не вносил показатели" />

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{summary ? `${summary.records} записей` : ''}</p>
        <div className="w-64">
          <Select
            value={templateId}
            onChange={(e) => setPicked(e.target.value)}
            options={available.map((t) => ({ value: t.id, label: t.name }))}
          />
        </div>
      </div>
      {isLoading && <Spinner />}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {summary?.metrics
          .filter((m) => m.series.length)
          .map((m) => (
            <Card key={m.key} className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-500">{m.label}</p>
                  <p className="mt-0.5 text-xl font-bold text-slate-900">
                    {typeof m.last === 'number' ? num(m.last, 1) : m.last}
                    {m.unit && <span className="ml-1 text-sm font-medium text-slate-400">{m.unit}</span>}
                  </p>
                </div>
                {m.type === 'number' && (
                  <div className="text-right text-xs text-slate-500">
                    <p>
                      Лучший: <b className="text-slate-800">{num(m.best, 1)}</b>
                    </p>
                    <p>
                      Всего: <b className="text-slate-800">{num(m.total, 1)}</b>
                    </p>
                  </div>
                )}
              </div>
              {m.type === 'number' && m.series.length > 1 && (
                <div className="mt-3 h-28">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={m.series} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={CHART.grid} />
                      <XAxis dataKey="date" {...axisProps} tickFormatter={(d) => fmtDate(d, 'd.MM')} fontSize={11} />
                      <YAxis {...axisProps} width={44} domain={['auto', 'auto']} fontSize={11} />
                      <Tooltip content={<ChartTooltip labelFormatter={(d) => fmtDate(d)} formatter={(v) => `${num(v, 1)} ${m.unit || ''}`} />} />
                      <Line
                        type="monotone"
                        dataKey="value"
                        name={m.label}
                        stroke={CHART.series1}
                        strokeWidth={2}
                        dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: CHART.series1 }}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          ))}
      </div>
    </div>
  )
}
