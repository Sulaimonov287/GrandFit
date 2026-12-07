import { ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui'
import { fmtDateTime } from '@/lib/format'
import { fmtPrice, ORDER_STATUS } from './common'
import { OrderDetails } from './OrderPage'

/** Cabinet → «Мои покупки»: orders placed in the marketplace while signed in. */
export function MyOrders() {
  const { data = [], isLoading } = useApi('my-orders', '/me/orders')
  if (isLoading) return <Spinner />
  if (!data.length)
    return (
      <Card>
        <EmptyState icon={ShoppingBag} title="Покупок пока нет" description="Экипировка и форма от клубов — в маркетплейсе" action={<Link to="/market"><Button icon={ShoppingBag}>Открыть маркетплейс</Button></Link>} />
      </Card>
    )
  return (
    <div className="space-y-4">
      {data.map((o) => (
        <Card key={o.id} className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <Link to={`/market/order/${o.token}`} className="font-bold text-slate-900 hover:text-brand-700">Заказ {o.number}</Link>
              <p className="text-xs text-slate-500">{fmtDateTime(o.created_at)} · {o.seller?.name} · {fmtPrice(o.total, o.currency)}</p>
            </div>
            <Badge tone={ORDER_STATUS[o.status][0]}>{ORDER_STATUS[o.status][1]}</Badge>
          </div>
          <OrderDetails order={o} compact />
        </Card>
      ))}
    </div>
  )
}
