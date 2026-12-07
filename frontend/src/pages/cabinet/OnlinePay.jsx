import clsx from 'clsx'
import { CheckCircle2, CreditCard, Download, ExternalLink, Receipt, ShieldCheck, Tag, Wallet, XCircle } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { api, downloadFile, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Input, Modal, Spinner } from '@/components/ui'
import { TARIFF_KINDS } from '@/lib/constants'
import { fmtDate, fmtDateTime, money } from '@/lib/format'

export const TXN_STATUS = {
  pending: ['amber', 'Ожидает оплаты'],
  paid: ['green', 'Оплачено'],
  failed: ['red', 'Отклонено'],
  cancelled: ['slate', 'Отменено'],
  refunded: ['violet', 'Возврат'],
}

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function ProviderPicker({ providers, value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {providers.map((p) => (
        <button
          key={p.code}
          type="button"
          onClick={() => onChange(p.code)}
          className={clsx(
            'cursor-pointer rounded-xl border-2 p-3 text-left transition',
            value === p.code ? 'border-transparent ring-2' : 'border-slate-200 hover:border-slate-300',
          )}
          style={value === p.code ? { '--tw-ring-color': p.color, background: `${p.color}0f` } : undefined}
        >
          <p className="flex items-center gap-2 font-bold text-slate-900">
            <span className="size-2.5 rounded-full" style={{ background: p.color }} /> {p.name}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{p.description}</p>
        </button>
      ))}
    </div>
  )
}

/**
 * Provider + method (card number / wallet by phone) + phone. value = { provider, method, phone }.
 * Live providers (real money) need the wallet phone up front; the bank confirms it with an SMS / push.
 */
export function PaymentChooser({ providers, value, onChange }) {
  const provider = providers.find((p) => p.code === value.provider) || providers[0]
  const set = (patch) => onChange({ ...value, provider: provider?.code, ...patch })
  if (!provider) return null
  const canPhone = provider.methods?.includes('phone')
  const method = canPhone ? value.method : 'card'
  return (
    <div className="space-y-3">
      <ProviderPicker providers={providers} value={provider.code} onChange={(code) => set({ provider: code })} />
      {canPhone && (
        <div className="grid grid-cols-2 gap-2">
          {[['card', 'Номер карты'], ['phone', `По телефону · ${provider.wallet}`]].map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => set({ method: v })}
              className={clsx('cursor-pointer rounded-xl border-2 px-3 py-2.5 text-sm font-semibold', method === v ? 'border-slate-900 text-slate-900' : 'border-slate-200 text-slate-500')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {method === 'phone' && (
        <Input
          value={value.phone || ''}
          onChange={(e) => set({ phone: e.target.value })}
          inputMode="tel"
          placeholder={`Номер в ${provider.wallet}: +992 93 123 45 67`}
          required={provider.mode === 'live'}
        />
      )}
      {provider.mode === 'live' && <p className="text-xs font-medium text-emerald-700">Реальная оплата через {provider.name}</p>}
    </div>
  )
}

/** Internal sandbox page -> SPA navigation; bank pages / redirect form -> full page load. */
export function goToCheckout(navigate, url) {
  if (url.startsWith('/pay/') || url.startsWith('/market/') || url.startsWith('/cabinet')) navigate(url)
  else window.location.href = url
}

/** One checkout modal for both cases: buying a tariff or paying (part of) a debt. */
function PayModal({ target, shop, athleteId, onClose }) {
  const navigate = useNavigate()
  const [pay, setPay] = useState({ provider: shop.providers[0]?.code, method: 'card', phone: '' })
  const provider = pay.provider
  const [promo, setPromo] = useState('')
  const [quote, setQuote] = useState(null)
  const [amount, setAmount] = useState(target?.debt ? String(target.debt) : '')
  const [busy, setBusy] = useState(false)
  // one key per opened modal: double clicks / retries never create a second payment
  const [key] = useState(newKey)
  const isDebt = target?.kind === 'debt'

  const applyPromo = async () => {
    try {
      const { data } = await api.post('/payments/quote', { tariff_id: target.tariff.id, promo_code: promo })
      setQuote(data)
      toast.success(`Скидка ${data.discount_percent}% применена`)
    } catch (e) {
      setQuote(null)
      toast.error(errorMessage(e))
    }
  }

  const go = async () => {
    setBusy(true)
    try {
      const method = { pay_method: pay.method, phone: pay.method === 'phone' ? pay.phone || null : null }
      const body = isDebt
        ? { purpose: 'debt', provider, athlete_id: athleteId, subscription_id: target.sub.id, amount: Number(amount), ...method }
        : { purpose: 'subscription', provider, athlete_id: athleteId, tariff_id: target.tariff.id, promo_code: quote ? promo : null, ...method }
      const { data } = await api.post('/payments/checkout', body, { headers: { 'Idempotency-Key': key } })
      if (!data.checkout_url) throw new Error('Платёж уже обработан')
      goToCheckout(navigate, data.checkout_url)
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  if (!target) return null
  const total = isDebt ? Number(amount || 0) : (quote?.amount ?? target.tariff.price)
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={isDebt ? 'Оплата долга' : `Покупка: ${target.tariff.name}`}
      description={isDebt ? `${target.sub.tariff.name} · долг ${money(target.sub.debt)}` : `${TARIFF_KINDS[target.tariff.kind]} · ${target.tariff.duration_days} дней`}
      footer={
        <Button size="lg" className="w-full" icon={CreditCard} loading={busy} disabled={!provider || total <= 0} onClick={go}>
          Перейти к оплате · {money(total)}
        </Button>
      }
    >
      <div className="space-y-5">
        {isDebt ? (
          <Field label="Сумма" hint="Можно оплатить частично">
            <Input type="number" min={1} max={target.sub.debt} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        ) : (
          <Field label="Промокод">
            <div className="flex gap-2">
              <Input icon={Tag} value={promo} onChange={(e) => { setPromo(e.target.value); setQuote(null) }} placeholder="Если есть" />
              <Button variant="secondary" onClick={applyPromo} disabled={!promo.trim()}>Применить</Button>
            </div>
            {quote && (
              <p className="mt-2 text-sm text-emerald-700">
                <s className="text-slate-400">{money(quote.price)}</s> → <b>{money(quote.amount)}</b> (−{quote.discount_percent}%)
              </p>
            )}
          </Field>
        )}
        <Field label="Способ оплаты">
          <PaymentChooser providers={shop.providers} value={pay} onChange={setPay} />
        </Field>
        <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          Данные карты вводятся на защищённой странице банка и не попадают в GrandFit. Абонемент активируется сразу после оплаты, чек — в истории ниже.
        </p>
      </div>
    </Modal>
  )
}

export function OnlinePay({ athleteId, highlight }) {
  const { data: shop, isLoading } = useApi('shop', '/payments/shop', { athlete_id: athleteId })
  const { data: history = [] } = useApi('my-payments', '/payments/my', { athlete_id: athleteId })
  const [target, setTarget] = useState(null)
  const returned = highlight ? history.find((t) => String(t.id) === String(highlight)) : null

  if (isLoading || !shop) return <Spinner />
  if (!shop.online_enabled)
    return <Card><EmptyState icon={Wallet} title="Клуб пока не принимает онлайн-оплату" description="Оплатить абонемент можно на рецепции" /></Card>

  return (
    <div className="space-y-6">
      {returned && (
        <div className={clsx('flex items-center gap-3 rounded-2xl p-4', returned.status === 'paid' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800')}>
          {returned.status === 'paid' ? <CheckCircle2 className="size-6" /> : <XCircle className="size-6" />}
          <div className="text-sm">
            <p className="font-semibold">{returned.status === 'paid' ? 'Оплата прошла — абонемент уже в кабинете' : 'Оплата не прошла'}</p>
            <p>{returned.description} · {money(returned.amount)}{returned.error ? ` · ${returned.error}` : ''}</p>
          </div>
        </div>
      )}

      {shop.debts.length > 0 && (
        <Card>
          <CardHeader title="К оплате" description="Можно погасить полностью или частично" />
          <div className="space-y-2 px-5 pb-5">
            {shop.debts.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50/50 px-4 py-3">
                <div>
                  <p className="font-semibold text-slate-900">{s.tariff.name}</p>
                  <p className="text-xs text-slate-500">{fmtDate(s.start_date)} — {fmtDate(s.end_date)} · оплачено {money(s.paid_amount)} из {money(s.price)}</p>
                </div>
                <Button size="sm" onClick={() => setTarget({ kind: 'debt', sub: s, debt: s.debt })}>Оплатить {money(s.debt)}</Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Купить абонемент онлайн" description={`Оплата: ${shop.providers.map((p) => p.name).join(', ')}`} />
        {shop.sandbox && (
          <p className="mx-5 mb-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Тестовый режим: используйте тестовые карты на странице оплаты, деньги не списываются.</p>
        )}
        <div className="grid grid-cols-1 gap-4 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
          {shop.tariffs.map((t) => (
            <div key={t.id} className="flex flex-col rounded-2xl border border-slate-200 p-4 transition hover:border-brand-300 hover:shadow-sm">
              <p className="text-[11px] font-semibold tracking-wide text-brand-600 uppercase">{TARIFF_KINDS[t.kind]}</p>
              <p className="mt-1 font-semibold text-slate-900">{t.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                {t.duration_days} дней · {t.visits_count ? `${t.visits_count} занятий` : 'безлимит'}
                {t.freeze_days_allowed ? ` · заморозка ${t.freeze_days_allowed} дн.` : ''}
              </p>
              <div className="mt-auto flex items-center justify-between pt-4">
                <p className="text-xl font-extrabold text-slate-900">{money(t.price)}</p>
                <Button size="sm" icon={CreditCard} onClick={() => setTarget({ kind: 'tariff', tariff: t })}>Купить</Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="История онлайн-оплат" />
        <DataTable
          rows={history}
          empty={<EmptyState icon={Receipt} title="Онлайн-оплат пока не было" />}
          columns={[
            { key: 'created_at', header: 'Дата', render: (t) => fmtDateTime(t.paid_at || t.created_at) },
            { key: 'description', header: 'Назначение', mobilePrimary: true, render: (t) => <span className="font-medium text-slate-800">{t.description}</span> },
            { key: 'provider', header: 'Способ', render: (t) => <span className="text-slate-600">{t.provider_name}{t.card_mask ? ` · ${t.card_mask}` : ''}</span> },
            { key: 'amount', header: 'Сумма', align: 'right', render: (t) => <b className="tabular-nums">{money(t.amount)}</b> },
            { key: 'status', header: 'Статус', render: (t) => <Badge tone={TXN_STATUS[t.status][0]}>{TXN_STATUS[t.status][1]}</Badge> },
            {
              key: 'x',
              header: '',
              align: 'right',
              render: (t) =>
                t.status === 'paid' ? (
                  <Button size="xs" variant="ghost" icon={Download} onClick={() => downloadFile(`/payments/transactions/${t.id}/receipt`, null, 'receipt.pdf').catch((e) => toast.error(errorMessage(e)))}>
                    Чек
                  </Button>
                ) : t.status === 'pending' && t.checkout_url ? (
                  <a href={t.checkout_url} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                    Оплатить <ExternalLink className="size-3" />
                  </a>
                ) : null,
            },
          ]}
        />
      </Card>

      <PayModal key={target ? JSON.stringify([target.kind, target.tariff?.id, target.sub?.id]) : 'none'} target={target} shop={shop} athleteId={athleteId} onClose={() => setTarget(null)} />
    </div>
  )
}
