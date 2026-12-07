import clsx from 'clsx'
import { CheckCircle2, CreditCard, Loader2, Lock, ShieldCheck, Smartphone, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { Button, Input, Spinner } from '@/components/ui'

const BRANDS = [
  ['Корти Милли', /^9762/],
  ['Humo', /^9860/],
  ['UzCard', /^8600/],
  ['Мир', /^220[0-4]/],
  ['Visa', /^4/],
  ['Mastercard', /^(5[1-5]|2[2-7])/],
  ['UnionPay', /^62/],
]
const digits = (v) => v.replace(/\D/g, '')
const brandOf = (v) => BRANDS.find(([, rx]) => rx.test(digits(v)))?.[0]
const fmtCard = (v) => digits(v).slice(0, 19).replace(/(.{4})/g, '$1 ').trim()
const fmtExp = (v) => {
  const d = digits(v).slice(0, 4)
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
}
const amountFmt = (v, c) => `${new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2 }).format(v)} ${c}`

/**
 * Hosted payment page. In SANDBOX mode GrandFit plays the bank: the card is checked here and
 * a signed callback goes to the webhook — the same path a real Alif / DC / Хумо callback takes.
 * With a live provider the client is redirected to the bank's own page instead.
 */
export default function Checkout() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useApi('checkout', `/payments/checkout/${token}`)
  const [card, setCard] = useState({ number: '', exp: '', cvc: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(null)
  const [phone, setPhone] = useState(null)
  const [otp, setOtp] = useState(null) // { phone, wallet, test_code }
  const [code, setCode] = useState('')

  if (isLoading) return <Spinner className="min-h-screen" />
  if (isError || !data) return <div className="flex min-h-screen items-center justify-center text-slate-500">Платёж не найден</div>

  const p = data.provider
  const brand = brandOf(card.number)
  const back = () => navigate(data.return_url || `/cabinet?payment=${data.id}`)

  const pay = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post(`/payments/checkout/${token}/pay`, { card_number: card.number, exp: card.exp, cvc: card.cvc })
      await refetch()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const canPhone = p.methods?.includes('phone')
  const mode = tab || (canPhone ? data.pay_method : 'card')
  const phoneValue = phone ?? data.payer_phone ?? ''
  const run = async (fn) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const sendCode = (e) => {
    e.preventDefault()
    run(async () => {
      const { data: d } = await api.post(`/payments/checkout/${token}/phone`, { phone: phoneValue })
      setOtp(d)
      setCode('')
    })
  }
  const confirmCode = (e) => {
    e.preventDefault()
    run(async () => {
      await api.post(`/payments/checkout/${token}/phone/confirm`, { code })
      await refetch()
    })
  }

  const cancel = async () => {
    await api.post(`/payments/checkout/${token}/cancel`).catch(() => {})
    back()
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md">
        <div className="overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-900/5">
          <div className="px-6 py-5 text-white" style={{ background: p.color }}>
            <div className="flex items-center justify-between">
              <p className="text-xl font-extrabold tracking-tight">{p.name}</p>
              <span className="flex items-center gap-1 text-xs font-medium text-white/80"><Lock className="size-3.5" /> Защищённая оплата</span>
            </div>
            <p className="mt-4 text-sm text-white/80">{data.club}</p>
            <p className="text-3xl font-extrabold">{amountFmt(data.amount, data.currency)}</p>
            <p className="mt-1 text-sm text-white/80">{data.description}</p>
          </div>

          {data.status === 'paid' && (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <CheckCircle2 className="size-16 text-emerald-500" />
              <p className="mt-4 text-xl font-bold text-slate-900">Оплата прошла успешно</p>
              <p className="mt-1 text-sm text-slate-500">Списано: {data.card_mask}</p>
              <Button className="mt-6 w-full" size="lg" onClick={back}>Вернуться в GrandFit</Button>
            </div>
          )}

          {(data.status === 'failed' || data.status === 'cancelled') && (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <XCircle className="size-16 text-rose-500" />
              <p className="mt-4 text-xl font-bold text-slate-900">{data.status === 'failed' ? 'Платёж отклонён' : 'Платёж отменён'}</p>
              <p className="mt-1 text-sm text-slate-500">{data.error || 'Деньги не списаны. Можно попробовать снова.'}</p>
              <Button className="mt-6 w-full" size="lg" onClick={back}>Вернуться и попробовать снова</Button>
            </div>
          )}

          {data.status === 'pending' && canPhone && (
            <div className="grid grid-cols-2 gap-1 border-b border-slate-100 px-6 pt-5 pb-0">
              {[['card', 'Картой', CreditCard], ['phone', `По номеру · ${p.wallet}`, Smartphone]].map(([v, label, Icon]) => (
                <button
                  key={v}
                  onClick={() => { setTab(v); setError('') }}
                  className={clsx('flex cursor-pointer items-center justify-center gap-1.5 border-b-2 pb-3 text-sm font-semibold', mode === v ? 'text-slate-900' : 'border-transparent text-slate-400')}
                  style={mode === v ? { borderColor: p.color } : undefined}
                >
                  <Icon className="size-4" /> {label}
                </button>
              ))}
            </div>
          )}

          {data.status === 'pending' && mode === 'phone' && (
            <div className="space-y-4 px-6 py-6">
              {!otp ? (
                <form onSubmit={sendCode} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">Номер телефона в {p.wallet}</label>
                    <Input icon={Smartphone} required inputMode="tel" autoComplete="tel" value={phoneValue} onChange={(e) => setPhone(e.target.value)} placeholder="+992 93 123 45 67" className="font-mono" />
                    <p className="mt-1.5 text-xs text-slate-500">Банк пришлёт код подтверждения в SMS или в приложение {p.wallet}</p>
                  </div>
                  {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                  <button type="submit" disabled={busy} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white transition hover:opacity-90 disabled:opacity-60" style={{ background: p.color }}>
                    {busy ? <Loader2 className="size-5 animate-spin" /> : 'Получить код'}
                  </button>
                </form>
              ) : (
                <form onSubmit={confirmCode} className="space-y-4">
                  <p className="text-sm text-slate-600">Код отправлен на <b className="text-slate-900">{otp.phone}</b></p>
                  <Input required autoFocus inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value))} placeholder="Код из SMS" className="text-center font-mono text-2xl tracking-[0.5em]" />
                  {otp.test_code && <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-800">Тестовый режим: код <b className="font-mono">{otp.test_code}</b></p>}
                  {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                  <button type="submit" disabled={busy || code.length < 4} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white transition hover:opacity-90 disabled:opacity-60" style={{ background: p.color }}>
                    {busy ? <Loader2 className="size-5 animate-spin" /> : <>Подтвердить оплату {amountFmt(data.amount, data.currency)}</>}
                  </button>
                  <button type="button" onClick={() => { setOtp(null); setError('') }} className="w-full cursor-pointer text-sm text-slate-500 hover:text-slate-800">Изменить номер</button>
                </form>
              )}
              <button type="button" onClick={cancel} className="w-full cursor-pointer text-sm text-slate-500 hover:text-slate-800">Отменить и вернуться</button>
            </div>
          )}

          {data.status === 'pending' && mode === 'card' && (
            <form onSubmit={pay} className="space-y-4 px-6 py-6">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Номер карты</label>
                <div className="relative">
                  <CreditCard className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    required
                    inputMode="numeric"
                    autoComplete="cc-number"
                    value={card.number}
                    onChange={(e) => setCard({ ...card, number: fmtCard(e.target.value) })}
                    placeholder="0000 0000 0000 0000"
                    className="pl-10 font-mono tracking-wider"
                  />
                  {brand && <span className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">{brand}</span>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Срок</label>
                  <Input required inputMode="numeric" autoComplete="cc-exp" value={card.exp} onChange={(e) => setCard({ ...card, exp: fmtExp(e.target.value) })} placeholder="ММ/ГГ" className="font-mono" />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">CVC</label>
                  <Input required inputMode="numeric" autoComplete="cc-csc" type="password" maxLength={4} value={card.cvc} onChange={(e) => setCard({ ...card, cvc: digits(e.target.value) })} placeholder="•••" className="font-mono" />
                </div>
              </div>
              {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white transition hover:opacity-90 disabled:opacity-60"
                style={{ background: p.color }}
              >
                {busy ? <Loader2 className="size-5 animate-spin" /> : <>Оплатить {amountFmt(data.amount, data.currency)}</>}
              </button>
              <button type="button" onClick={cancel} className="w-full cursor-pointer text-sm text-slate-500 hover:text-slate-800">
                Отменить и вернуться
              </button>
              <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="size-3.5" /> Номер карты не сохраняется в GrandFit
              </p>
            </form>
          )}
        </div>

        {data.status === 'pending' && p.mode === 'sandbox' && mode === 'phone' && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <p className="font-semibold text-amber-900">Тестовый режим — деньги не списываются</p>
            <p className="mt-1">Любой номер +992 — код покажется на экране. Номер, оканчивающийся на 0000, — отказ «недостаточно средств».</p>
          </div>
        )}
        {data.status === 'pending' && p.mode === 'sandbox' && mode === 'card' && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <p className="font-semibold text-amber-900">Тестовый режим — деньги не списываются</p>
            <p className="mt-1 text-amber-800">Нажмите на карту, чтобы подставить её. Срок — любой будущий, CVC — любые 3 цифры.</p>
            <div className="mt-3 space-y-1.5">
              {data.test_cards.map((c) => (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => setCard({ number: c.number, exp: '12/30', cvc: '123' })}
                  className={clsx('flex w-full cursor-pointer items-center justify-between rounded-lg bg-white px-3 py-2 text-left ring-1 ring-amber-200 hover:ring-amber-400')}
                >
                  <span className="font-mono text-[13px] text-slate-800">{c.number}</span>
                  <span className={clsx('text-xs', c.result.startsWith('Отказ') ? 'text-rose-600' : 'text-emerald-700')}>{c.brand} · {c.result}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="mt-4 text-center text-xs text-slate-400">
          Платёж для клуба «{data.club}» через <Link to="/welcome" className="underline">GrandFit</Link>
        </p>
      </div>
    </div>
  )
}
