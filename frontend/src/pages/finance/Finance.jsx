import { endOfMonth, startOfMonth, subMonths } from 'date-fns'
import { AlertCircle, FileSpreadsheet, FileText, Plus, Receipt, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { api, downloadFile, errorMessage } from '@/api/client'
import { useApi, useApiMutation, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, CardHeader, DataTable, FormModal, Input, PageHeader, Segmented, StatCard, Tabs } from '@/components/ui'
import { PAYMENT_METHODS, SALARY_SCHEMES, toOptions } from '@/lib/constants'
import { fmtDate, fmtDateTime, isoDate, money } from '@/lib/format'
import { OnlinePayments } from './OnlinePayments'
import RevenueChart from './RevenueChart'

const EXPENSE_CATEGORIES = ['Аренда', 'Зарплата', 'Коммунальные услуги', 'Инвентарь', 'Маркетинг', 'Ремонт', 'Прочее']

function usePeriod() {
  const [preset, setPreset] = useState('month')
  const [custom, setCustom] = useState({ from: isoDate(startOfMonth(new Date())), to: isoDate() })
  const now = new Date()
  const range =
    preset === 'month'
      ? { from: isoDate(startOfMonth(now)), to: isoDate(now) }
      : preset === 'prev'
        ? { from: isoDate(startOfMonth(subMonths(now, 1))), to: isoDate(endOfMonth(subMonths(now, 1))) }
        : preset === 'quarter'
          ? { from: isoDate(startOfMonth(subMonths(now, 2))), to: isoDate(now) }
          : custom
  return { preset, setPreset, custom, setCustom, params: { date_from: range.from, date_to: range.to } }
}

export default function Finance() {
  const navigate = useNavigate()
  const refs = useRefs()
  const period = usePeriod()
  const [tab, setTab] = useState('payments')
  const [modal, setModal] = useState(null)
  const close = () => setModal(null)

  const { data: summary } = useApi('finance', '/finance/summary', period.params)
  const { data: payments = [], isLoading: lp } = useApi('payments', '/finance/payments', period.params, { enabled: tab === 'payments' })
  const { data: expenses = [], isLoading: le } = useApi('expenses', '/expenses', null, { enabled: tab === 'expenses' })
  const { data: payroll } = useApi('finance', '/finance/payroll', period.params, { enabled: tab === 'payroll' })
  const { data: debts = [] } = useApi('subscriptions', '/finance/debts', null, { enabled: tab === 'debts' })
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: modal === 'payment' })

  const pay = useApiMutation((b) => api.post('/finance/payments', b), {
    invalidate: ['payments', 'finance', 'dashboard', 'subscriptions'],
    success: 'Платёж проведён',
    onSuccess: close,
  })
  const expenseCrud = useCrud('expenses', '/expenses', { invalidate: ['finance'] })

  const exportReport = async (report, fmt) => {
    try {
      await downloadFile('/finance/export', { ...period.params, report, fmt }, `${report}.${fmt}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const reportForTab = tab === 'expenses' ? 'expenses' : tab === 'payroll' ? 'payroll' : 'payments'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Финансы"
        description="Доходы, расходы, зарплаты и задолженности"
        actions={
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportReport(reportForTab, 'xlsx')}>
              Excel
            </Button>
            <Button variant="secondary" icon={FileText} onClick={() => exportReport(reportForTab, 'pdf')}>
              PDF
            </Button>
            <Button variant="secondary" icon={Receipt} onClick={() => setModal('expense')}>
              Расход
            </Button>
            <Button icon={Plus} onClick={() => setModal('payment')}>
              Принять оплату
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={period.preset}
          onChange={period.setPreset}
          options={[
            { value: 'month', label: 'Этот месяц' },
            { value: 'prev', label: 'Прошлый месяц' },
            { value: 'quarter', label: '3 месяца' },
            { value: 'custom', label: 'Период' },
          ]}
        />
        {period.preset === 'custom' && (
          <div className="flex items-center gap-2">
            <Input type="date" value={period.custom.from} onChange={(e) => period.setCustom((c) => ({ ...c, from: e.target.value }))} className="w-40 py-2" />
            <span className="text-slate-400">—</span>
            <Input type="date" value={period.custom.to} onChange={(e) => period.setCustom((c) => ({ ...c, to: e.target.value }))} className="w-40 py-2" />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Доходы" value={money(summary?.income)} icon={TrendingUp} tone="green" hint={`${summary?.payments_count ?? 0} платежей`} />
        <StatCard label="Расходы" value={money(summary?.expenses)} icon={TrendingDown} tone="rose" hint={summary?.refunds ? `возвраты ${money(summary.refunds)}` : 'за период'} />
        <StatCard label="Прибыль" value={money(summary?.profit)} icon={Wallet} tone="brand" hint="доходы − возвраты − расходы" />
        <StatCard label="Долги клиентов" value={money(summary?.debt)} icon={AlertCircle} tone="amber" hint="на текущий момент" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RevenueChart />
        </div>
        <Card>
          <CardHeader title="По способам оплаты" />
          <div className="space-y-3 px-5 pb-5">
            {summary?.by_method.map((m) => (
              <div key={m.method} className="flex items-center justify-between text-sm">
                <span className="text-slate-600">{m.label}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{money(m.amount)}</span>
              </div>
            ))}
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-sm font-semibold text-slate-800">Расходы по категориям</p>
              {summary?.by_category.length === 0 && <p className="text-sm text-slate-400">Нет расходов</p>}
              {summary?.by_category.map((c) => (
                <div key={c.category} className="flex items-center justify-between py-1 text-sm">
                  <span className="text-slate-600">{c.category}</span>
                  <span className="font-medium text-slate-800 tabular-nums">{money(c.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <Tabs
          className="px-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'payments', label: 'Платежи' },
            { value: 'expenses', label: 'Расходы' },
            { value: 'payroll', label: 'Зарплата тренеров' },
            { value: 'debts', label: 'Должники' },
            { value: 'online', label: 'Онлайн-оплаты' },
          ]}
        />
        {tab === 'online' && <OnlinePayments />}
        {tab === 'payments' && (
          <DataTable
            loading={lp}
            rows={payments}
            columns={[
              { key: 'paid_at', header: 'Дата', sortable: true, render: (p) => fmtDateTime(p.paid_at) },
              {
                key: 'athlete',
                mobilePrimary: true,
                header: 'Спортсмен',
                render: (p) =>
                  p.athlete ? (
                    <button onClick={() => navigate(`/athletes/${p.athlete.id}`)} className="flex cursor-pointer items-center gap-2 hover:text-brand-700">
                      <Avatar name={p.athlete.full_name} size="xs" /> {p.athlete.full_name}
                    </button>
                  ) : (
                    '—'
                  ),
              },
              { key: 'kind', header: 'Тип', render: (p) => (p.kind === 'income' ? <Badge tone="green">Оплата</Badge> : <Badge tone="red">Возврат</Badge>) },
              { key: 'method', header: 'Способ', render: (p) => PAYMENT_METHODS[p.method] },
              { key: 'note', header: 'Комментарий', render: (p) => <span className="text-slate-500">{p.note || '—'}</span> },
              {
                key: 'amount',
                header: 'Сумма',
                align: 'right',
                sortable: true,
                render: (p) => (
                  <span className={`font-semibold tabular-nums ${p.kind === 'refund' ? 'text-rose-600' : 'text-slate-900'}`}>
                    {p.kind === 'refund' ? '−' : '+'}
                    {money(p.amount)}
                  </span>
                ),
              },
            ]}
          />
        )}
        {tab === 'expenses' && (
          <DataTable
            loading={le}
            rows={expenses}
            columns={[
              { key: 'expense_date', header: 'Дата', sortable: true, render: (e) => fmtDate(e.expense_date) },
              { key: 'category', header: 'Категория', sortable: true, render: (e) => <Badge>{e.category}</Badge> },
              { key: 'branch', header: 'Филиал', render: (e) => refs.branchById[e.branch_id]?.name || '—' },
              { key: 'note', header: 'Комментарий', render: (e) => e.note || '—' },
              { key: 'amount', header: 'Сумма', align: 'right', sortable: true, render: (e) => <span className="font-semibold tabular-nums">{money(e.amount)}</span> },
              {
                key: 'x',
                header: '',
                align: 'right',
                render: (e) => <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => expenseCrud.remove.mutate(e.id)} />,
              },
            ]}
          />
        )}
        {tab === 'payroll' && (
          <>
            <DataTable
              rows={payroll?.rows || []}
              rowKey="coach_id"
              columns={[
                { key: 'coach_name', header: 'Тренер', render: (r) => <span className="font-medium text-slate-900">{r.coach_name}</span> },
                { key: 'scheme', header: 'Схема', render: (r) => SALARY_SCHEMES[r.scheme] },
                { key: 'rate', header: 'Ставка', align: 'right', render: (r) => money(r.rate) },
                { key: 'sessions', header: 'Тренировок', align: 'right' },
                { key: 'visits', header: 'Посещений', align: 'right' },
                { key: 'amount', header: 'К выплате', align: 'right', render: (r) => <span className="font-bold text-slate-900 tabular-nums">{money(r.amount)}</span> },
              ]}
            />
            <div className="flex justify-end border-t border-slate-100 px-5 py-4 text-sm">
              Итого к выплате: <b className="ml-2 text-slate-900">{money(payroll?.total)}</b>
            </div>
          </>
        )}
        {tab === 'debts' && (
          <DataTable
            rows={debts}
            onRowClick={(s) => navigate(`/athletes/${s.athlete_id}`)}
            columns={[
              {
                key: 'athlete',
                header: 'Спортсмен',
                render: (s) => (
                  <div className="flex items-center gap-2">
                    <Avatar name={s.athlete.full_name} size="xs" /> {s.athlete.full_name}
                  </div>
                ),
              },
              { key: 'tariff', header: 'Абонемент', render: (s) => s.tariff.name },
              { key: 'start', header: 'С', render: (s) => fmtDate(s.start_date) },
              { key: 'price', header: 'Цена', align: 'right', render: (s) => money(s.price) },
              { key: 'paid', header: 'Оплачено', align: 'right', render: (s) => money(s.paid_amount) },
              { key: 'debt', header: 'Долг', align: 'right', sortable: true, render: (s) => <span className="font-semibold text-rose-600">{money(s.debt)}</span> },
            ]}
          />
        )}
      </Card>

      <FormModal
        open={modal === 'payment'}
        onClose={close}
        title="Приём оплаты"
        fields={[
          { name: 'athlete_id', label: 'Спортсмен', type: 'select', numeric: true, required: true, span: 2, options: athletes.map((a) => ({ value: a.id, label: a.full_name })) },
          { name: 'amount', label: 'Сумма', type: 'number', required: true, min: 0.01, step: '0.01' },
          { name: 'method', label: 'Способ', type: 'select', required: true, default: 'cash', options: toOptions(PAYMENT_METHODS) },
          { name: 'kind', label: 'Тип', type: 'select', required: true, default: 'income', options: [{ value: 'income', label: 'Оплата' }, { value: 'refund', label: 'Возврат' }] },
          { name: 'note', label: 'Комментарий' },
        ]}
        onSubmit={(v) => pay.mutate(v)}
        loading={pay.isPending}
        submitText="Провести"
      />
      <FormModal
        open={modal === 'expense'}
        onClose={close}
        title="Новый расход"
        fields={[
          { name: 'category', label: 'Категория', type: 'select', required: true, default: 'Аренда', options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })) },
          { name: 'amount', label: 'Сумма', type: 'number', required: true, min: 0.01, step: '0.01' },
          { name: 'expense_date', label: 'Дата', type: 'date', required: true, default: isoDate() },
          { name: 'branch_id', label: 'Филиал', type: 'select', numeric: true, options: refs.branchOptions },
          { name: 'note', label: 'Комментарий', span: 2 },
        ]}
        onSubmit={(v) => expenseCrud.create.mutate(v, { onSuccess: close })}
        loading={expenseCrud.create.isPending}
      />
    </div>
  )
}
