import { CheckCircle2, Clock, ExternalLink, Globe2, Pencil, Plus, ShoppingBag, Trash2, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, Card, ConfirmDialog, EmptyState, FormModal, PageHeader, Spinner } from '@/components/ui'
import { fmtDate } from '@/lib/format'
import { CATEGORY_LABEL, fmtPrice, PRODUCT_FIELDS, PRODUCT_STATUS, ProductImage } from './common'

const STEPS = [
  [Plus, 'Заполните карточку', 'название, цена, количество, размеры, фото и описание'],
  [Clock, 'Клуб проверяет', 'владелец или менеджер вашего клуба одобряет товар'],
  [Globe2, 'Виден всем клубам', 'товар появляется в GrandFit Marketplace для покупателей всех клубов'],
  [ShoppingBag, 'Покупка', 'заказ и оплату проводит клуб, вы получаете уведомление'],
]

/** Any club member (athlete, parent, coach…) proposes goods; the club owner / manager publishes them. */
export default function MyProducts() {
  const { isAdmin } = useAuth()
  const { data = [], isLoading } = useApi('my-products', '/me/products')
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const close = () => setEditing(null)
  const inv = ['my-products', 'shop-products', 'shop-products-admin', 'shop-summary']
  const create = useApiMutation((b) => api.post('/me/products', b), {
    invalidate: inv,
    success: (p) => (p.status === 'approved' ? 'Товар опубликован' : 'Отправлено на проверку клубу'),
    onSuccess: close,
  })
  const update = useApiMutation(({ id, ...b }) => api.patch(`/me/products/${id}`, b), {
    invalidate: inv,
    success: (p) => (p.status === 'pending' ? 'Изменения отправлены на проверку' : 'Сохранено'),
    onSuccess: close,
  })
  const remove = useApiMutation((id) => api.delete(`/me/products/${id}`), { invalidate: inv, success: 'Товар снят', onSuccess: () => setDeleting(null) })

  const counts = data.reduce((acc, p) => ({ ...acc, [p.status]: (acc[p.status] || 0) + 1 }), {})

  return (
    <div className="space-y-6">
      <PageHeader
        title="Мои товары"
        description="Продавайте экипировку через GrandFit Marketplace — его видят все клубы платформы"
        actions={
          <>
            <Link to="/market"><Button variant="secondary" iconRight={ExternalLink}>Маркетплейс</Button></Link>
            <Button icon={Plus} onClick={() => setEditing('new')}>Предложить товар</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {STEPS.map(([Icon, title, text], i) => (
          <Card key={title} className="flex gap-3 p-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">{i + 1}</span>
            <div>
              <p className="flex items-center gap-1.5 font-semibold text-slate-900"><Icon className="size-4 text-brand-600" /> {title}</p>
              <p className="mt-0.5 text-xs text-slate-500">{isAdmin && i === 1 ? 'вы администратор — ваши товары публикуются сразу' : text}</p>
            </div>
          </Card>
        ))}
      </div>

      {data.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {Object.entries(PRODUCT_STATUS).map(([k, [tone, label]]) => counts[k] ? <Badge key={k} tone={tone}>{label}: {counts[k]}</Badge> : null)}
        </div>
      )}

      {isLoading && <Spinner />}
      {!isLoading && data.length === 0 && (
        <Card>
          <EmptyState icon={ShoppingBag} title="Вы ещё ничего не продаёте" description="Перчатки, которые стали малы? Мяч, форма, тренажёр? Выставьте их — клуб проверит и опубликует."
            action={<Button icon={Plus} onClick={() => setEditing('new')}>Предложить товар</Button>} />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {data.map((p) => (
          <Card key={p.id} className="flex gap-4 p-4">
            <ProductImage product={p} className="size-24 shrink-0 rounded-xl" iconClass="size-9" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-bold text-slate-900">{p.name}</p>
                <Badge tone={PRODUCT_STATUS[p.status][0]}>
                  {p.status === 'approved' ? <CheckCircle2 className="size-3" /> : p.status === 'rejected' ? <XCircle className="size-3" /> : <Clock className="size-3" />}
                  {PRODUCT_STATUS[p.status][1]}
                </Badge>
              </div>
              <p className="text-sm text-slate-500">
                {CATEGORY_LABEL[p.category]} · {fmtPrice(p.price)} · {p.stock} шт.{p.sold ? ` · продано ${p.sold}` : ''}
              </p>
              {p.status === 'rejected' && p.reject_reason && (
                <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Причина: {p.reject_reason}. Исправьте и сохраните — товар снова уйдёт на проверку.</p>
              )}
              {p.status === 'pending' && <p className="mt-2 text-xs text-amber-700">Ожидает проверки клубом · отправлен {fmtDate(p.created_at)}</p>}
              {p.status === 'approved' && !p.is_active && <p className="mt-2 text-xs text-slate-500">Скрыт вами из маркетплейса</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {p.status === 'approved' && p.is_active && (
                  <Link to={`/market/product/${p.id}`}><Button size="xs" variant="secondary" iconRight={ExternalLink}>Открыть в маркетплейсе</Button></Link>
                )}
                <Button size="xs" variant="ghost" icon={Pencil} onClick={() => setEditing(p)}>Изменить</Button>
                <Button size="xs" variant="danger-ghost" icon={Trash2} onClick={() => setDeleting(p)}>Снять</Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <FormModal
        open={!!editing}
        onClose={close}
        size="lg"
        title={editing === 'new' ? 'Новый товар' : 'Изменить товар'}
        description={isAdmin ? 'Вы администратор клуба — товар будет опубликован сразу' : 'После сохранения товар проверит владелец или менеджер клуба'}
        fields={PRODUCT_FIELDS}
        initialValues={editing !== 'new' && editing ? editing : undefined}
        submitText={isAdmin ? 'Опубликовать' : 'Отправить на проверку'}
        onSubmit={(v) => (editing === 'new' ? create.mutate(v) : update.mutate({ id: editing.id, ...v }))}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Снять товар?"
        message={`«${deleting?.name}» исчезнет из маркетплейса. Уже оформленные заказы сохранятся.`}
        confirmText="Снять"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </div>
  )
}
