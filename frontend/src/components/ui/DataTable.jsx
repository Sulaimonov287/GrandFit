import clsx from 'clsx'
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { EmptyState, Skeleton } from './Misc'

/**
 * columns: [{ key, header, render?(row), sortable?, sortValue?(row), className?, align?,
 *             mobile?: false        — hide this column in the phone card view
 *             mobilePrimary?: true  — use this column as the card title (default: the first one)
 *             mobileLabel?: string  — label in the card when the header is short/cryptic (e.g. "#") }]
 *
 * Desktop/tablet (≥ 640px): a classic table.
 * Phone (< 640px): every row becomes a compact card — the first column is the title,
 * the others are "label · value" lines, and columns without a header (row actions) go to
 * the card footer. Nothing scrolls sideways.
 */
export function DataTable({ columns, rows = [], loading, onRowClick, empty, rowKey = 'id', className, dense }) {
  const [sort, setSort] = useState(null)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.key === sort.key)
    const get = col?.sortValue || ((r) => r[sort.key])
    return [...rows].sort((a, b) => {
      const va = get(a)
      const vb = get(b)
      if (va == null) return 1
      if (vb == null) return -1
      const cmp = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb), 'ru')
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }, [rows, sort, columns])

  const toggleSort = (key) =>
    setSort((s) => (s?.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null))

  const cell = (c, row) => (c.render ? c.render(row) : (row[c.key] ?? '—'))
  const visible = columns.filter((c) => c.mobile !== false)
  const primary = visible.find((c) => c.mobilePrimary) || visible[0]
  const rest = visible.filter((c) => c !== primary)
  const label = (c) => c.mobileLabel || c.header
  const details = rest.filter((c) => label(c))
  const actions = rest.filter((c) => !label(c))

  return (
    <div className={className}>
      {/* ---------- phone: cards */}
      <ul className="divide-y divide-slate-100 sm:hidden">
        {loading &&
          Array.from({ length: 4 }).map((_, i) => (
            <li key={i} className="space-y-2 px-4 py-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </li>
          ))}
        {!loading &&
          sorted.map((row, idx) => (
            <li
              key={row[rowKey] ?? idx}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={clsx('px-4 py-3.5', onRowClick && 'cursor-pointer active:bg-slate-50')}
            >
              {primary && (
                <div className="flex min-w-0 items-center gap-2">
                  <div className="min-w-0 flex-1 text-[15px] [&_*]:max-w-full">{cell(primary, row)}</div>
                  {onRowClick && <ChevronRight className="size-4 shrink-0 text-slate-300" />}
                </div>
              )}
              {details.length > 0 && (
                <dl className="mt-2.5 space-y-1.5">
                  {details.map((c) => (
                    <div key={c.key} className="flex min-w-0 items-start justify-between gap-3 text-[13px]">
                      <dt className="shrink-0 pt-px text-slate-500">{label(c)}</dt>
                      <dd className="min-w-0 text-right font-medium break-words text-slate-800">{cell(c, row)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {actions.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                  {actions.map((c) => (
                    <div key={c.key}>{cell(c, row)}</div>
                  ))}
                </div>
              )}
            </li>
          ))}
      </ul>

      {/* ---------- tablet & desktop: table */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100">
              {columns.map((c) => (
                <th
                  key={c.key}
                  onClick={() => c.sortable && toggleSort(c.key)}
                  className={clsx(
                    'px-4 py-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase first:pl-5 last:pr-5',
                    c.align === 'right' ? 'text-right' : 'text-left',
                    c.sortable && 'cursor-pointer select-none hover:text-slate-800',
                    c.headerClassName,
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    {c.header}
                    {sort?.key === c.key &&
                      (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading &&
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>
                  {columns.map((c) => (
                    <td key={c.key} className="px-4 py-3.5 first:pl-5 last:pr-5">
                      <Skeleton className="h-4 w-full max-w-[140px]" />
                    </td>
                  ))}
                </tr>
              ))}
            {!loading &&
              sorted.map((row, idx) => (
                <tr
                  key={row[rowKey] ?? idx}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={clsx('group transition-colors', onRowClick && 'cursor-pointer hover:bg-slate-50/80')}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={clsx(
                        'px-4 first:pl-5 last:pr-5',
                        dense ? 'py-2.5' : 'py-3.5',
                        c.align === 'right' && 'text-right',
                        c.className,
                      )}
                    >
                      {cell(c, row)}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && (empty ?? <EmptyState title="Нет данных" />)}
    </div>
  )
}
