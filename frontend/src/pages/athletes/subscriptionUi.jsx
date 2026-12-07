import clsx from 'clsx'
import { CalendarPlus, Ban, RefreshCw, Snowflake, Sun, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { Button, Card, Field, FormModal, Input, Modal, Progress, Select, StatusBadge, Switch } from '@/components/ui'
import { PAYMENT_METHODS, SUB_STATUS, TARIFF_KINDS, toOptions } from '@/lib/constants'
import { fmtDate, money } from '@/lib/format'

const INVALIDATE = ['subscriptions', 'athletes', 'athlete', 'dashboard', 'finance', 'payments']

export function SellSubscriptionModal({ open, onClose, athleteId, athletes }) {
  const { data: tariffs = [] } = useApi('tariffs', '/tariffs', { is_active: true })
  const [form, setForm] = useState({ athlete_id: athleteId || '', tariff_id: '', start_date: '', promo_code: '', pay: true, pay_method: 'cash', auto_renew: false })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const tariff = tariffs.find((t) => t.id === Number(form.tariff_id))

  const sell = useApiMutation((body) => api.post('/subscriptions', body), {
    invalidate: INVALIDATE,
    success: 'Абонемент оформлен',
    onSuccess: onClose,
  })

  const submit = (e) => {
    e.preventDefault()
    sell.mutate({
      athlete_id: Number(form.athlete_id || athleteId),
      tariff_id: Number(form.tariff_id),
      start_date: form.start_date || null,
      promo_code: form.promo_code || null,
      auto_renew: form.auto_renew,
      pay_amount: form.pay && tariff ? tariff.price : null,
      pay_method: form.pay_method,
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Продажа абонемента"
      description="Выберите тариф — оплату можно принять сразу или позже"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" form="sell-form" loading={sell.isPending} disabled={!form.tariff_id}>
            Оформить {tariff && `· ${money(tariff.price)}`}
          </Button>
        </>
      }
    >
      <form id="sell-form" onSubmit={submit} className="space-y-5">
        {!athleteId && (
          <Field label="Спортсмен" required>
            <Select
              required
              value={form.athlete_id}
              onChange={(e) => set('athlete_id', e.target.value)}
              placeholder="Выберите спортсмена"
              options={(athletes || []).map((a) => ({ value: a.id, label: a.full_name }))}
            />
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tariffs.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => set('tariff_id', t.id)}
              className={clsx(
                'cursor-pointer rounded-xl border p-4 text-left transition',
                Number(form.tariff_id) === t.id
                  ? 'border-brand-400 bg-brand-50/60 ring-4 ring-brand-100'
                  : 'border-slate-200 hover:border-slate-300',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900">{t.name}</p>
                <p className="font-bold whitespace-nowrap text-brand-700">{money(t.price)}</p>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {TARIFF_KINDS[t.kind]} · {t.duration_days} дн.
                {t.visits_count ? ` · ${t.visits_count} занятий` : ' · безлимит'}
              </p>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Дата начала" hint="По умолчанию — сегодня">
            <Input type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
          </Field>
          <Field label="Промокод">
            <Input value={form.promo_code} onChange={(e) => set('promo_code', e.target.value)} placeholder="WELCOME10" className="uppercase" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-6 rounded-xl bg-slate-50 p-4">
          <Switch checked={form.pay} onChange={(v) => set('pay', v)} label="Принять оплату сейчас" />
          {form.pay && (
            <div className="w-44">
              <Select value={form.pay_method} onChange={(e) => set('pay_method', e.target.value)} options={toOptions(PAYMENT_METHODS)} />
            </div>
          )}
          <Switch checked={form.auto_renew} onChange={(v) => set('auto_renew', v)} label="Автопродление" />
        </div>
      </form>
    </Modal>
  )
}

function useSubAction(subId, path, success, onSuccess) {
  return useApiMutation((body) => api.post(`/subscriptions/${subId}/${path}`, body), {
    invalidate: INVALIDATE,
    success,
    onSuccess,
  })
}

export function SubscriptionCard({ sub }) {
  const [dialog, setDialog] = useState(null)
  const close = () => setDialog(null)
  const freeze = useSubAction(sub.id, 'freeze', 'Абонемент заморожен', close)
  const unfreeze = useSubAction(sub.id, 'unfreeze', 'Абонемент разморожен', close)
  const extend = useSubAction(sub.id, 'extend', 'Абонемент продлён', close)
  const cancel = useSubAction(sub.id, 'cancel', 'Абонемент отменён', close)
  const renew = useSubAction(sub.id, 'renew', 'Создан новый абонемент', close)
  const pay = useApiMutation((body) => api.post('/finance/payments', body), { invalidate: INVALIDATE, success: 'Оплата принята', onSuccess: close })

  const daysLeft = Math.ceil((new Date(sub.end_date) - new Date()) / 86400000)
  const total = Math.max(1, Math.ceil((new Date(sub.end_date) - new Date(sub.start_date)) / 86400000))
  const freezeLeft = sub.tariff.freeze_days_allowed - sub.freeze_days_used
  const isLive = sub.status === 'active' || sub.status === 'frozen'

  const fields = useMemo(
    () => ({
      freeze: [{ name: 'days', label: `Дней заморозки (доступно ${freezeLeft})`, type: 'number', required: true, min: 1, default: Math.min(7, freezeLeft) }],
      extend: [
        { name: 'days', label: 'Добавить дней', type: 'number', default: 0, min: 0 },
        { name: 'visits', label: 'Добавить занятий', type: 'number', default: 0, min: 0, hidden: () => sub.visits_left == null },
      ],
      cancel: [
        { name: 'refund_amount', label: `Сумма возврата (оплачено ${money(sub.paid_amount)})`, type: 'number', default: 0, min: 0, step: '0.01' },
        { name: 'refund_method', label: 'Способ возврата', type: 'select', options: toOptions(PAYMENT_METHODS), default: 'cash', required: true },
        { name: 'reason', label: 'Причина', type: 'textarea' },
      ],
      pay: [
        { name: 'amount', label: 'Сумма', type: 'number', required: true, default: sub.debt, step: '0.01', min: 0.01 },
        { name: 'method', label: 'Способ оплаты', type: 'select', options: toOptions(PAYMENT_METHODS), default: 'cash', required: true },
      ],
    }),
    [sub, freezeLeft],
  )

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-semibold text-slate-900">{sub.tariff.name}</p>
            <StatusBadge map={SUB_STATUS} value={sub.status} />
            {sub.auto_renew && <span className="text-xs font-medium text-brand-600">↻ авто</span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {fmtDate(sub.start_date)} — {fmtDate(sub.end_date)}
            {sub.status === 'frozen' && ` · заморожен до ${fmtDate(sub.frozen_until)}`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-slate-900">{money(sub.price)}</p>
          {sub.discount_percent > 0 && <p className="text-xs text-emerald-600">скидка {sub.discount_percent}%</p>}
          {sub.debt > 0 && <p className="text-xs font-semibold text-rose-600">долг {money(sub.debt)}</p>}
        </div>
      </div>

      {isLive && (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="text-slate-500">Срок</span>
              <span className="font-medium text-slate-700">{daysLeft > 0 ? `${daysLeft} дн. осталось` : 'истекает'}</span>
            </div>
            <Progress value={Math.max(0, daysLeft)} max={total} tone={daysLeft <= 3 ? 'red' : 'brand'} />
          </div>
          {sub.visits_total != null && (
            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-slate-500">Занятия</span>
                <span className="font-medium text-slate-700">
                  {sub.visits_left} из {sub.visits_total}
                </span>
              </div>
              <Progress value={sub.visits_left} max={sub.visits_total} tone={sub.visits_left <= 2 ? 'amber' : 'green'} />
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
        {sub.debt > 0 && sub.status !== 'cancelled' && (
          <Button size="xs" variant="success" icon={Wallet} onClick={() => setDialog('pay')}>
            Оплатить
          </Button>
        )}
        {sub.status === 'active' && freezeLeft > 0 && (
          <Button size="xs" variant="secondary" icon={Snowflake} onClick={() => setDialog('freeze')}>
            Заморозить
          </Button>
        )}
        {sub.status === 'frozen' && (
          <Button size="xs" variant="secondary" icon={Sun} loading={unfreeze.isPending} onClick={() => unfreeze.mutate()}>
            Разморозить
          </Button>
        )}
        {sub.status !== 'cancelled' && (
          <Button size="xs" variant="secondary" icon={CalendarPlus} onClick={() => setDialog('extend')}>
            Продлить
          </Button>
        )}
        <Button size="xs" variant="secondary" icon={RefreshCw} loading={renew.isPending} onClick={() => renew.mutate()}>
          Купить снова
        </Button>
        {isLive && (
          <Button size="xs" variant="danger-ghost" icon={Ban} onClick={() => setDialog('cancel')}>
            Отменить
          </Button>
        )}
      </div>

      <FormModal open={dialog === 'freeze'} onClose={close} title="Заморозка абонемента" description="Срок действия будет продлён на дни заморозки" fields={fields.freeze} onSubmit={(v) => freeze.mutate(v)} loading={freeze.isPending} size="sm" />
      <FormModal open={dialog === 'extend'} onClose={close} title="Продление" fields={fields.extend} onSubmit={(v) => extend.mutate({ days: v.days || 0, visits: v.visits || 0 })} loading={extend.isPending} size="sm" />
      <FormModal open={dialog === 'cancel'} onClose={close} title="Отмена абонемента" fields={fields.cancel} onSubmit={(v) => cancel.mutate({ ...v, refund_amount: v.refund_amount || 0 })} loading={cancel.isPending} submitText="Отменить абонемент" size="sm" />
      <FormModal open={dialog === 'pay'} onClose={close} title="Приём оплаты" fields={fields.pay} onSubmit={(v) => pay.mutate({ ...v, subscription_id: sub.id, athlete_id: sub.athlete_id })} loading={pay.isPending} submitText="Принять оплату" size="sm" />
    </Card>
  )
}
