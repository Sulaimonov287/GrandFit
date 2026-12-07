import { CheckCircle2, ExternalLink, PackageCheck, Pencil, Plus, ShoppingBag, Trash2, TriangleAlert, Wallet, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation, useCrud } from '@/api/hooks'
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, FormModal, Modal, PageHeader, SearchInput, Segmented, StatCard, Tabs, Textarea } from '@/components/ui'
import { fmtDateTime, money } from '@/lib/format'
import { CATEGORY_LABEL, fmtPrice, ORDER_STATUS, PRODUCT_FIELDS, PRODUCT_STATUS, ProductImage } from './common'
import { OrderDetails } from './OrderPage'

const NEXT = {
  new: [['ready', 'Готов к выдаче', PackageCheck], ['completed', 'Выдан', CheckCircle2]],
  paid: [['ready', 'Готов к выдаче', PackageCheck], ['completed', 'Выдан', CheckCircle2]],
  ready: [['completed', 'Выдан', CheckCircle2]],
}

function Orders() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [cancelling, setCancelling] = useState(null)
  const { data: orders = [], isLoading } = useApi('shop-orders', '/shop/orders', { ...(status ? { status } : {}), ...(q ? { q } : {}) })
  const change = useApiMutation(({ id, status: s }) => api.patch(`/shop/orders/${id}`, { status: s }), {
    invalidate: ['shop-orders', 'shop-summary', 'payments', 'finance'],
    success: (o) => `Заказ ${o.number}: ${ORDER_STATUS[o.status][1].toLowerCase()}`,
    onSuccess: () => setCancelling(null),
  })

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={status} onChange={setStatus} options={[{ value: '', label: 'Все' }, ...Object.entries(ORDER_STATUS).map(([value, [, label]]) => ({ value, label }))]} />
        <SearchInput value={q} onChange={setQ} placeholder="Имя или телефон" className="w-64" />
      </div>
      {!isLoading && orders.length === 0 && <EmptyState icon={ShoppingBag} title="Заказов нет" />}
      {orders.map((o) => (
        <div key={o.id} className="rounded-2xl border border-slate-200 p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900">
                {o.number} · {fmtPrice(o.total, o.currency)}{' '}
                <Badge tone={ORDER_STATUS[o.status][0]} className="ml-1">{ORDER_STATUS[o.status][1]}</Badge>
                {o.is_paid ? (o.status !== 'paid' && <Badge tone="green" className="ml-1">Оплачен</Badge>) : o.status !== 'cancelled' && <Badge tone="amber" className="ml-1">{o.payment === 'card' ? 'Ждёт оплаты картой' : 'Оплата при получении'}</Badge>}
              </p>
              <p className="mt-0.5 text-sm text-slate-600">{o.buyer_name} · <a href={`tel:${o.phone}`} className="font-medium text-brand-700">{o.phone}</a>{o.email ? ` · ${o.email}` : ''}</p>
              <p className="text-xs text-slate-400">{fmtDateTime(o.created_at)}{o.comment ? ` · «${o.comment}»` : ''}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(NEXT[o.status] || []).map(([s, label, Icon]) => (
                <Button key={s} size="sm" variant={s === 'completed' ? 'success' : 'secondary'} icon={Icon} loading={change.isPending && change.variables?.id === o.id && change.variables?.status === s}
                  disabled={o.payment === 'card' && !o.is_paid} onClick={() => change.mutate({ id: o.id, status: s })}>
                  {label}
                </Button>
              ))}
              {o.status !== 'completed' && o.status !== 'cancelled' && (
                <Button size="sm" variant="danger-ghost" icon={XCircle} onClick={() => setCancelling(o)}>Отменить</Button>
              )}
            </div>
          </div>
          <OrderDetails order={o} compact />
        </div>
      ))}
      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        title={`Отменить заказ ${cancelling?.number}?`}
        message={cancelling?.is_paid ? 'Заказ оплачен — в финансах будет записан возврат. Верните деньги клиенту.' : 'Товар вернётся в продажу.'}
        confirmText="Отменить заказ"
        loading={change.isPending}
        onConfirm={() => change.mutate({ id: cancelling.id, status: 'cancelled' })}
      />
    </div>
  )
}

function Products() {
  const [q, setQ] = useState('')
  const { data = [], isLoading } = useApi('shop-products-admin', '/shop/products', q ? { q } : null)
  const { create, update, remove } = useCrud('shop-products-admin', '/shop/products', { invalidate: ['shop-summary'] })
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const close = () => setEditing(null)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
        <SearchInput value={q} onChange={setQ} placeholder="Название, бренд, артикул" className="w-72" />
        <Button icon={Plus} onClick={() => setEditing('new')}>Добавить товар</Button>
      </div>
      <DataTable
        loading={isLoading}
        rows={data}
        empty={<EmptyState icon={ShoppingBag} title="Товаров пока нет" description="Добавьте перчатки, мячи, форму клуба…" />}
        columns={[
          {
            key: 'name',
            header: 'Товар',
            render: (p) => (
              <div className="flex items-center gap-3">
                <ProductImage product={p} className="size-11 shrink-0 rounded-lg" iconClass="size-5" />
                <div>
                  <p className={p.is_active ? 'font-medium text-slate-900' : 'font-medium text-slate-400 line-through'}>{p.name}</p>
                  <p className="text-xs text-slate-500">{[p.brand, p.sku, p.sizes.length ? p.sizes.join(' / ') : null].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
            ),
          },
          { key: 'status', header: 'Статус', render: (p) => <Badge tone={PRODUCT_STATUS[p.status][0]}>{PRODUCT_STATUS[p.status][1]}</Badge> },
          { key: 'author', header: 'Автор', render: (p) => <span className="text-xs text-slate-500">{p.submitted_by_name || '—'}</span> },
          { key: 'category', header: 'Категория', render: (p) => <Badge>{CATEGORY_LABEL[p.category]}</Badge> },
          { key: 'price', header: 'Цена', align: 'right', sortable: true, render: (p) => <span className="tabular-nums">{money(p.price)}{p.old_price ? <s className="ml-1 text-xs text-slate-400">{money(p.old_price)}</s> : null}</span> },
          { key: 'stock', header: 'Остаток', align: 'right', sortable: true, render: (p) => <span className={p.stock <= 2 ? 'font-semibold text-rose-600' : 'tabular-nums'}>{p.stock}</span> },
          { key: 'sold', header: 'Продано', align: 'right', sortable: true },
          {
            key: 'x',
            header: '',
            align: 'right',
            render: (p) => (
              <div className="flex justify-end gap-1">
                <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => setEditing(p)} />
                <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => setDeleting(p)} />
              </div>
            ),
          },
        ]}
      />
      <FormModal
        open={!!editing}
        onClose={close}
        size="lg"
        title={editing === 'new' ? 'Новый товар' : 'Редактирование товара'}
        fields={PRODUCT_FIELDS}
        initialValues={editing !== 'new' && editing ? editing : undefined}
        onSubmit={(v) => {
          if (editing === 'new') create.mutate(v, { onSuccess: close })
          else update.mutate({ id: editing.id, ...v }, { onSuccess: close })
        }}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Удалить товар?"
        message={`${deleting?.name}. Чтобы просто скрыть его, снимите галочку «Показывать в маркетплейсе».`}
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}


/** Products proposed by club members: approve → visible in the marketplace of ALL clubs. */
function Moderation() {
  const { data = [], isLoading } = useApi('shop-products-admin', '/shop/products', { status: 'pending' })
  const [rejecting, setRejecting] = useState(null)
  const [reason, setReason] = useState('')
  const inv = ['shop-products-admin', 'shop-summary']
  const approve = useApiMutation((id) => api.post(`/shop/products/${id}/approve`), { invalidate: inv, success: (p) => `«${p.name}» опубликован для всех клубов` })
  const reject = useApiMutation(({ id, reason: r }) => api.post(`/shop/products/${id}/reject`, { reason: r }), {
    invalidate: inv,
    success: 'Товар отклонён, автор получит уведомление',
    onSuccess: () => { setRejecting(null); setReason('') },
  })
  if (!isLoading && data.length === 0)
    return <EmptyState icon={CheckCircle2} title="Нечего проверять" description="Когда участник клуба предложит товар, он появится здесь" className="py-12" />
  return (
    <div className="space-y-3 p-5">
      <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">
        Участники клуба предлагают свои товары. После одобрения товар появляется в GrandFit Marketplace и его видят покупатели <b>всех клубов</b>. Заказ, выдачу и оплату проводит ваш клуб.
      </p>
      {data.map((p) => (
        <div key={p.id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-4 sm:flex-row">
          <ProductImage product={p} className="size-28 shrink-0 rounded-xl" iconClass="size-10" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-bold text-slate-900">{p.name}</p>
              <Badge>{CATEGORY_LABEL[p.category]}</Badge>
            </div>
            <p className="text-sm text-slate-500">
              {p.brand ? `${p.brand} · ` : ''}{fmtPrice(p.price)}{p.old_price ? ` (было ${fmtPrice(p.old_price)})` : ''} · {p.stock} шт.
              {p.sizes.length ? ` · размеры: ${p.sizes.join(', ')}` : ''}
            </p>
            {p.description && <p className="mt-2 line-clamp-3 text-sm text-slate-700">{p.description}</p>}
            <p className="mt-2 text-xs text-slate-400">Предложил: {p.submitted_by_name || '—'} · {fmtDateTime(p.created_at)}{p.images.length ? ` · фото: ${p.images.length}` : ' · без фото'}</p>
          </div>
          <div className="flex shrink-0 gap-2 sm:flex-col">
            <Button variant="success" icon={CheckCircle2} loading={approve.isPending && approve.variables === p.id} onClick={() => approve.mutate(p.id)}>Одобрить</Button>
            <Button variant="danger-ghost" icon={XCircle} onClick={() => setRejecting(p)}>Отклонить</Button>
          </div>
        </div>
      ))}
      <Modal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title={`Отклонить «${rejecting?.name}»?`}
        description="Автор увидит причину и сможет исправить товар"
        footer={
          <Button variant="danger" className="w-full" loading={reject.isPending} disabled={reason.trim().length < 3} onClick={() => reject.mutate({ id: rejecting.id, reason })}>
            Отклонить
          </Button>
        }
      >
        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Например: добавьте фото и укажите размер" />
      </Modal>
    </div>
  )
}

export default function ShopAdmin() {
  const [tab, setTab] = useState('orders')
  const { data: s } = useApi('shop-summary', '/shop/summary')
  return (
    <div className="space-y-6">
      <PageHeader
        title="Магазин клуба"
        description="Товары клуба и его участников в GrandFit Marketplace — их видят покупатели всех клубов"
        actions={<Link to="/market" target="_blank"><Button variant="secondary" iconRight={ExternalLink}>Открыть маркетплейс</Button></Link>}
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Выручка магазина" value={money(s?.revenue)} icon={Wallet} tone="green" hint="оплаченные заказы" />
        <StatCard label="Заказы в работе" value={s?.to_process ?? 0} icon={ShoppingBag} tone="amber" hint={`всего ${s?.orders ?? 0}`} />
        <StatCard label="На проверке" value={s?.pending ?? 0} icon={PackageCheck} tone="brand" hint={`товаров всего ${s?.products ?? 0}`} />
        <StatCard label="Заканчиваются" value={s?.low_stock ?? 0} icon={TriangleAlert} tone="rose" hint="остаток ≤ 2 шт." />
      </div>
      <Card>
        <Tabs className="px-3" value={tab} onChange={setTab} tabs={[
            { value: 'orders', label: 'Заказы', count: s?.to_process || undefined },
            { value: 'moderation', label: 'На проверке', count: s?.pending || undefined },
            { value: 'products', label: 'Товары', count: s?.products },
          ]} />
        {tab === 'orders' && <Orders />}
        {tab === 'moderation' && <Moderation />}
        {tab === 'products' && <Products />}
      </Card>
    </div>
  )
}
