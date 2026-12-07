// Shared chart tokens (validated with the dataviz palette validator: 2 slots, light surface).
export const CHART = {
  series1: '#6366f1', // income / primary
  series2: '#f47230', // expenses (contrast < 3:1 → always paired with legend + tooltip + table)
  grid: 'rgba(148,163,184,0.18)', // works on light and dark surfaces
  axis: '#94a3b8',
  text: '#475569',
}

export const axisProps = {
  tick: { fill: CHART.axis, fontSize: 12 },
  tickLine: false,
  axisLine: false,
}

export function ChartTooltip({ active, payload, label, formatter = (v) => v, labelFormatter = (l) => l }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-pop">
      <p className="mb-1 text-xs font-medium text-slate-500">{labelFormatter(label)}</p>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-sm">
          <span className="size-2.5 rounded-sm" style={{ background: p.color || p.fill }} />
          <span className="text-slate-600">{p.name}</span>
          <span className="ml-auto pl-4 font-semibold text-slate-900 tabular-nums">{formatter(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
