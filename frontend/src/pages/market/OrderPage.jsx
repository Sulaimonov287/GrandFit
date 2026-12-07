import clsx from 'clsx'
import { CheckCircle2, Clock, CreditCard, PackageCheck, Store, Truck, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { Logo } from '@/components/layout/Logo'
import { Badge, Button, Card, Spinner } from '@/components/ui'
import { fmtDateTime } from '@/lib/format'
import { goToCheckout, PaymentChooser } from '@/pages/cabinet/OnlinePay'
import { fmtPrice, ORDER_STATUS, ProductImage } from './common'

const STEPS = [
  ['new', 'Оформлен'],
  ['paid', 'Оплачен'],
  ['ready', 'Готов'],
  ['completed', 'Получен'],
]

export function OrderDetails({ order, compact }) {
  const reached = order.status === 'cancelled' ? -1 : STEPS.findIndex(([s]) => s === order.status) + (order.status === 'new' && order.is_paid ? 1 : 0)
  return (
    <div className="space-y-4">
      {order.status === 'cancelled' ? (
        <p className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600"><XCircle className="size-4" /> Заказ отменён</p>
      ) : (
        <div className="flex items-center">
          {STEPS.map(([s, label], i) => (
            <div key={s} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1">
                <span className={clsx('flex size-7 items-center justify-center rounded-full text-xs font-bold', i <= reached ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500')}>{i + 1}</span>
                <span className={clsx('text-[11px] whitespace-nowrap', i <= reached ? 'font-semibold text-slate-800' : 'text-slate-400')}>{label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={clsx('mx-1 mb-5 h-0.5 flex-1', i < reached ? 'bg-emerald-500' : 'bg-slate-200')} />}
            </div>
          ))}
        </div>
      )}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {order.items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 px-4 py-3">
            {!compact && <ProductImage product={{ ...it, category: 'accessories' }} className="size-12 shrink-0 rounded-lg" iconClass="size-5" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{it.name}</p>
              <p className="text-xs text-slate-500">{it.size ? `Размер ${it.size} · ` : ''}{it.qty} × {fmtPrice(it.price, order.currency)}</p>
            </div>
            <span className="text-sm font-semibold tabular-nums">{fmtPrice(it.price * it.qty, order.currency)}</span>
          </div>
        ))}
        <div className="flex justify-between px-4 py-3 text-sm">
          <span className="text-slate-500">Итого</span>
          <b className="text-lg text-slate-900">{fmtPrice(order.total, order.currency)}</b>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800">{order.delivery === 'pickup' ? <Store className="size-4" /> : <Truck className="size-4" />} {order.delivery === 'pickup' ? 'Самовывоз' : 'Доставка'}</p>
          <p className="mt-1 text-slate-600">{order.delivery === 'pickup' ? `${order.seller?.name}${order.seller?.address ? `, ${order.seller.address}` : ''}` : order.address}</p>
          {order.seller?.phone && <p className="text-slate-500">Тел. клуба: {order.seller.phone}</p>}
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="flex items-center gap-1.5 font-semibold text-slate-800"><CreditCard className="size-4" /> {order.payment === 'card' ? 'Картой онлайн' : 'При получении'}</p>
          <p className="mt-1 text-slate-600">{order.is_paid ? 'Оплачено' : order.payment === 'card' ? 'Ожидает оплаты' : 'Оплата в клубе'}</p>
          {order.payment_error && !order.is_paid && <p className="text-rose-600">{order.payment_error}</p>}
        </div>
      </div>
    </div>
  )
}

export default function OrderPage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { data: order, isLoading, isError } = useApi('order', `/public/shop/orders/${token}`)
  const { data: methods } = useApi('pay-methods', '/public/shop/payment-methods')
  const [pay, setPay] = useState({ provider: '', method: 'card', phone: '' })
  const [busy, setBusy] = useState(false)

  if (isLoading) return <Spinner className="min-h-screen" />
  if (isError || !order) return <div className="flex min-h-screen items-center justify-center text-slate-500">Заказ не найден</div>
  const [tone, label] = ORDER_STATUS[order.status]
  const needsPayment = order.payment === 'card' && !order.is_paid && order.status === 'new'

  const payAgain = async () => {
    setBusy(true)
    try {
      const { data } = await api.post(`/public/shop/orders/${token}/pay`, {
        provider: pay.provider || methods.providers[0].code,
        pay_method: pay.method,
        wallet_phone: pay.method === 'phone' ? pay.phone || null : null,
      })
      goToCheckout(navigate, data.checkout_url)
    } catch (e) {
      toast.error(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-night-950">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link to="/market"><Logo dark /></Link>
          <Link to="/market" className="text-sm font-medium text-slate-300 hover:text-white">← В каталог</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div className="flex flex-col items-center text-center">
          {order.is_paid || order.payment === 'on_pickup' ? <CheckCircle2 className="size-14 text-emerald-500" /> : order.status === 'cancelled' ? <XCircle className="size-14 text-slate-400" /> : <Clock className="size-14 text-amber-500" />}
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Заказ {order.number}</h1>
          <p className="mt-1 text-sm text-slate-500">{fmtDateTime(order.created_at)} · {order.seller?.name}</p>
          <Badge tone={tone} className="mt-2">{label}</Badge>
          {order.payment === 'on_pickup' && order.status === 'new' && <p className="mt-3 text-sm text-slate-600">Клуб свяжется с вами по номеру {order.phone}. Оплата — при получении.</p>}
        </div>

        {needsPayment && methods && (
          <Card className="space-y-4 p-5">
            <p className="font-semibold text-slate-900">{order.payment_error ? 'Оплата не прошла — попробуйте ещё раз' : 'Заказ ожидает оплаты'}</p>
            {order.checkout_url && !order.payment_error ? (
              <Button className="w-full" size="lg" onClick={() => goToCheckout(navigate, order.checkout_url)}>Продолжить оплату · {fmtPrice(order.total, order.currency)}</Button>
            ) : (
              <>
                <PaymentChooser providers={methods.providers} value={{ ...pay, provider: pay.provider || methods.providers[0]?.code }} onChange={setPay} />
                <Button className="w-full" size="lg" loading={busy} onClick={payAgain}>Оплатить {fmtPrice(order.total, order.currency)}</Button>
              </>
            )}
            <p className="text-xs text-slate-500">Неоплаченный заказ автоматически отменится через 24 часа, товар вернётся в продажу.</p>
          </Card>
        )}

        <Card className="p-5">
          <OrderDetails order={order} />
        </Card>
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400"><PackageCheck className="size-3.5" /> Сохраните эту страницу — по ссылке всегда виден статус заказа</p>
      </main>
    </div>
  )
}
