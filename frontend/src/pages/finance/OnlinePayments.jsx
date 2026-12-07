import { CheckCircle2, RefreshCw, ScrollText, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { Avatar, Badge, Button, DataTable, Segmented } from '@/components/ui'
import { fmtDateTime, money } from '@/lib/format'
import { TXN_STATUS } from '@/pages/cabinet/OnlinePay'

const EVENT_TONES = {
  checkout_created: 'sky',
  webhook: 'slate',
  paid: 'green',
  failed: 'red',
  cancelled: 'slate',
  expired: 'slate',
  duplicate: 'amber',
  amount_mismatch: 'red',
  signature_invalid: 'red',
  fulfil_failed: 'red',
  reconciled: 'violet',
  checkout_error: 'red',
}

/** Finance → «Онлайн-оплаты»: transactions, provider split, journal and reconciliation (сверка). */
export function OnlinePayments() {
  const navigate = useNavigate()
  const [view, setView] = useState('txns')
  const [status, setStatus] = useState('')
  const { data: summary } = useApi('online-summary', '/payments/admin/summary')
  const { data: txns = [], isLoading } = useApi('online-txns', '/payments/admin/transactions', status ? { status } : null, { enabled: view === 'txns' })
  const { data: events = [] } = useApi('online-events', '/payments/admin/events', null, { enabled: view === 'journal' })
  const reconcile = useApiMutation(() => api.post('/payments/admin/reconcile'), {
    invalidate: ['online-summary', 'online-txns', 'online-events'],
    success: (r) => (r.issues.length ? `Найдено расхождений: ${r.issues.length}` : `Сверка пройдена: ${r.checked} операций без расхождений`),
  })

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 border-b border-slate-100 px-5 py-4 lg:grid-cols-5">
        <div>
          <p className="text-xs text-slate-500">Получено онлайн</p>
          <p className="text-lg font-bold text-slate-900">{money(summary?.paid_amount)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Успешных оплат</p>
          <p className="text-lg font-bold text-slate-900">{summary?.paid ?? 0}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Конверсия</p>
          <p className="text-lg font-bold text-slate-900">{summary?.conversion != null ? `${summary.conversion}%` : '—'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Ожидают / отклонены</p>
          <p className="text-lg font-bold text-slate-900">{summary?.pending ?? 0} / {summary?.failed ?? 0}</p>
        </div>
        <div className="col-span-2 flex flex-wrap gap-1.5 lg:col-span-1">
          {summary?.by_provider.map((p) => (
            <Badge key={p.provider} tone="slate">{p.name}: {money(p.amount)}</Badge>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
        <Segmented value={view} onChange={setView} size="sm" options={[{ value: 'txns', label: 'Транзакции' }, { value: 'journal', label: 'Журнал операций' }]} />
        <div className="flex items-center gap-2">
          {view === 'txns' && (
            <Segmented
              size="sm"
              value={status}
              onChange={setStatus}
              options={[{ value: '', label: 'Все' }, { value: 'paid', label: 'Оплачено' }, { value: 'pending', label: 'Ожидают' }, { value: 'failed', label: 'Отклонены' }]}
            />
          )}
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={reconcile.isPending} onClick={() => reconcile.mutate()}>
            Сверка
          </Button>
        </div>
      </div>

      {reconcile.data && (
        <div className={`mx-5 mb-3 rounded-xl px-4 py-3 text-sm ${reconcile.data.issues.length ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
          <p className="flex items-center gap-2 font-semibold">
            {reconcile.data.issues.length ? <TriangleAlert className="size-4" /> : <CheckCircle2 className="size-4" />}
            Проверено {reconcile.data.checked} операций · оплачено {reconcile.data.paid} на {money(reconcile.data.paid_amount)}
            {reconcile.data.expired_now ? ` · просрочено и закрыто: ${reconcile.data.expired_now}` : ''}
          </p>
          {reconcile.data.issues.map((i) => <p key={`${i.transaction_id}-${i.problem}`} className="mt-1">GF-{String(i.transaction_id).padStart(6, '0')}: {i.problem}</p>)}
        </div>
      )}

      {view === 'txns' ? (
        <DataTable
          loading={isLoading}
          rows={txns}
          onRowClick={(t) => t.athlete_id && navigate(`/athletes/${t.athlete_id}`)}
          columns={[
            { key: 'id', header: '№', render: (t) => <span className="font-mono text-xs text-slate-500">GF-{String(t.id).padStart(6, '0')}</span> },
            { key: 'created_at', header: 'Дата', render: (t) => fmtDateTime(t.paid_at || t.created_at) },
            { key: 'description', header: 'Назначение', mobilePrimary: true, render: (t) => <span className="flex items-center gap-2"><Avatar name={t.description.split('· ').pop()} size="xs" />{t.description}</span> },
            { key: 'provider', header: 'Провайдер', render: (t) => <span className="text-slate-600">{t.provider_name}{t.card_mask ? ` · ${t.card_mask}` : ''}</span> },
            { key: 'bank', header: '№ банка', render: (t) => <span className="font-mono text-xs text-slate-400">{t.provider_txn_id || '—'}</span> },
            { key: 'amount', header: 'Сумма', align: 'right', render: (t) => <b className="tabular-nums">{money(t.amount)}</b> },
            { key: 'status', header: 'Статус', render: (t) => <Badge tone={TXN_STATUS[t.status][0]}>{TXN_STATUS[t.status][1]}</Badge> },
          ]}
        />
      ) : (
        <DataTable
          rows={events}
          dense
          columns={[
            { key: 'created_at', header: 'Время', render: (e) => fmtDateTime(e.created_at) },
            { key: 'kind', header: 'Событие', render: (e) => <Badge tone={EVENT_TONES[e.kind] || 'slate'}><ScrollText className="size-3" />{e.kind}</Badge> },
            { key: 'provider', header: 'Провайдер', render: (e) => e.provider },
            { key: 'transaction_id', header: 'Транзакция', render: (e) => (e.transaction_id ? `GF-${String(e.transaction_id).padStart(6, '0')}` : '—') },
            { key: 'message', header: 'Детали', render: (e) => <span className="text-slate-600">{e.message || '—'}</span> },
          ]}
        />
      )}
    </div>
  )
}
