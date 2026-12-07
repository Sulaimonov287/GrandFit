import { CreditCard, Pencil, Plus, Tag, Ticket, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FormModal,
  PageHeader,
  Segmented,
  StatusBadge,
  Tabs,
} from '@/components/ui'
import { SUB_STATUS, TARIFF_KINDS, toOptions } from '@/lib/constants'
import { fmtDate, money } from '@/lib/format'
import { SellSubscriptionModal } from './athletes/subscriptionUi'
import { HoverLift, Stagger } from '@/components/motion'

const tariffFields = (refs) => [
  { name: 'name', label: 'Название', required: true, span: 2, placeholder: 'Бокс · 12 занятий' },
  { name: 'kind', label: 'Тип', type: 'select', required: true, default: 'visits', options: toOptions(TARIFF_KINDS) },
  { name: 'direction_id', label: 'Направление', type: 'select', numeric: true, options: refs.directionOptions, placeholder: 'Все направления' },
  { name: 'price', label: 'Цена', type: 'number', required: true, step: '0.01', min: 0 },
  { name: 'duration_days', label: 'Срок (дней)', type: 'number', required: true, default: 30, min: 1 },
  { name: 'visits_count', label: 'Кол-во занятий', type: 'number', min: 1, hint: 'Пусто = безлимит', hidden: (v) => v.kind === 'unlimited' || v.kind === 'time' },
  { name: 'freeze_days_allowed', label: 'Дней заморозки', type: 'number', default: 0, min: 0 },
  { name: 'max_members', label: 'Участников (семейный)', type: 'number', default: 1, min: 1, hidden: (v) => v.kind !== 'family' },
  { name: 'is_active', label: 'Доступен для продажи', type: 'checkbox', default: true, span: 2 },
  { name: 'description', label: 'Описание', type: 'textarea' },
]

const promoFields = [
  { name: 'code', label: 'Код', required: true, placeholder: 'SUMMER25' },
  { name: 'discount_percent', label: 'Скидка, %', type: 'number', required: true, min: 1, default: 10 },
  { name: 'valid_until', label: 'Действует до', type: 'date' },
  { name: 'max_uses', label: 'Лимит использований', type: 'number', min: 1 },
  { name: 'is_active', label: 'Активен', type: 'checkbox', default: true, span: 2 },
]

function SubscriptionsTab() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [filter, setFilter] = useState('active')
  const [selling, setSelling] = useState(() => searchParams.get('sell') === '1')
  const params =
    filter === 'expiring' ? { expiring_in_days: 7 } : filter === 'debt' ? { with_debt: true } : filter === 'all' ? {} : { status: filter }
  const { data = [], isLoading } = useApi('subscriptions', '/subscriptions', params)
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: selling })

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: 'Активные' },
            { value: 'expiring', label: 'Истекают' },
            { value: 'frozen', label: 'Заморожены' },
            { value: 'debt', label: 'С долгом' },
            { value: 'expired', label: 'Истёкшие' },
            { value: 'all', label: 'Все' },
          ]}
        />
        <Button icon={Plus} onClick={() => setSelling(true)}>
          Продать абонемент
        </Button>
      </div>
      <DataTable
        loading={isLoading}
        rows={data}
        onRowClick={(s) => navigate(`/athletes/${s.athlete_id}`)}
        empty={<EmptyState icon={CreditCard} title="Абонементов не найдено" />}
        columns={[
          {
            key: 'athlete',
            header: 'Спортсмен',
            sortable: true,
            sortValue: (s) => s.athlete.full_name,
            render: (s) => (
              <div className="flex items-center gap-3">
                <Avatar name={s.athlete.full_name} size="sm" />
                <span className="font-medium text-slate-900">{s.athlete.full_name}</span>
              </div>
            ),
          },
          { key: 'tariff', header: 'Тариф', render: (s) => s.tariff.name },
          { key: 'status', header: 'Статус', render: (s) => <StatusBadge map={SUB_STATUS} value={s.status} /> },
          {
            key: 'period',
            header: 'Период',
            sortable: true,
            sortValue: (s) => s.end_date,
            render: (s) => (
              <span className="text-[13px] text-slate-600">
                {fmtDate(s.start_date, 'dd.MM')} – {fmtDate(s.end_date, 'dd.MM.yy')}
              </span>
            ),
          },
          {
            key: 'visits',
            header: 'Занятия',
            render: (s) => (s.visits_total != null ? `${s.visits_left} / ${s.visits_total}` : <span className="text-slate-400">∞</span>),
          },
          { key: 'price', header: 'Цена', align: 'right', sortable: true, render: (s) => money(s.price) },
          {
            key: 'debt',
            header: 'Долг',
            align: 'right',
            sortable: true,
            render: (s) => (s.debt > 0 ? <span className="font-semibold text-rose-600">{money(s.debt)}</span> : <span className="text-slate-400">—</span>),
          },
        ]}
      />
      <SellSubscriptionModal open={selling} onClose={() => setSelling(false)} athletes={athletes} />
    </Card>
  )
}

function TariffsTab() {
  const refs = useRefs()
  const { isAdmin } = useAuth()
  const { data = [] } = useApi('tariffs', '/tariffs')
  const { create, update, remove } = useCrud('tariffs', '/tariffs')
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const close = () => setEditing(null)

  return (
    <div>
      {isAdmin && (
        <div className="mb-4 flex justify-end">
          <Button icon={Plus} onClick={() => setEditing('new')}>
            Новый тариф
          </Button>
        </div>
      )}
      <Stagger key={data.length} className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {data.map((t) => {
          const dir = refs.directionById[t.direction_id]
          return (
            <HoverLift key={t.id} className={`card relative flex flex-col p-5 transition-shadow hover:shadow-pop ${t.is_active ? '' : 'opacity-60'}`}>
              <div className="flex items-start justify-between gap-2">
                <Badge tone="brand">{TARIFF_KINDS[t.kind]}</Badge>
                {!t.is_active && <Badge>Скрыт</Badge>}
              </div>
              <p className="mt-3 text-[17px] font-semibold text-slate-900">{t.name}</p>
              <p className="text-sm text-slate-500">{dir ? dir.name : 'Все направления'}</p>
              <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{money(t.price)}</p>
              <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
                <li>• Срок: {t.duration_days} дн.</li>
                <li>• {t.visits_count ? `${t.visits_count} занятий` : 'Безлимитное посещение'}</li>
                <li>• Заморозка: {t.freeze_days_allowed ? `до ${t.freeze_days_allowed} дн.` : 'нет'}</li>
                {t.kind === 'family' && <li>• До {t.max_members} участников</li>}
              </ul>
              {isAdmin && (
                <div className="mt-auto flex justify-end gap-1 pt-4">
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(t)}>
                    Изменить
                  </Button>
                  <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={() => setDeleting(t)} />
                </div>
              )}
            </HoverLift>
          )
        })}
      </Stagger>
      {data.length === 0 && (
        <Card>
          <EmptyState icon={Ticket} title="Тарифов нет" description="Создайте первый тариф для продажи абонементов" />
        </Card>
      )}
      <FormModal
        open={!!editing}
        onClose={close}
        title={editing === 'new' ? 'Новый тариф' : 'Редактирование тарифа'}
        size="lg"
        fields={tariffFields(refs)}
        initialValues={editing !== 'new' ? editing : undefined}
        onSubmit={(v) => (editing === 'new' ? create.mutate(v, { onSuccess: close }) : update.mutate({ id: editing.id, ...v }, { onSuccess: close }))}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Удалить тариф?"
        message="Если по тарифу уже проданы абонементы — лучше скройте его (снимите «Доступен для продажи»)."
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  )
}

function PromoTab() {
  const { data = [], isLoading } = useApi('promo', '/promo-codes')
  const { create, update, remove } = useCrud('promo', '/promo-codes')
  const [editing, setEditing] = useState(null)
  const close = () => setEditing(null)
  return (
    <Card>
      <div className="flex justify-end border-b border-slate-100 p-4">
        <Button icon={Plus} onClick={() => setEditing('new')}>
          Новый промокод
        </Button>
      </div>
      <DataTable
        loading={isLoading}
        rows={data}
        empty={<EmptyState icon={Tag} title="Промокодов нет" />}
        columns={[
          { key: 'code', header: 'Код', render: (p) => <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[13px] font-semibold">{p.code}</span> },
          { key: 'discount_percent', header: 'Скидка', render: (p) => <Badge tone="green">−{p.discount_percent}%</Badge> },
          { key: 'valid_until', header: 'До', render: (p) => (p.valid_until ? fmtDate(p.valid_until) : 'Бессрочно') },
          { key: 'uses', header: 'Использований', render: (p) => `${p.used_count}${p.max_uses ? ` / ${p.max_uses}` : ''}` },
          { key: 'is_active', header: 'Статус', render: (p) => (p.is_active ? <Badge tone="green" dot>Активен</Badge> : <Badge>Выключен</Badge>) },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (p) => (
              <div className="flex justify-end gap-1">
                <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => setEditing(p)} />
                <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => remove.mutate(p.id)} />
              </div>
            ),
          },
        ]}
      />
      <FormModal
        open={!!editing}
        onClose={close}
        title={editing === 'new' ? 'Новый промокод' : 'Промокод'}
        fields={promoFields}
        initialValues={editing !== 'new' ? editing : undefined}
        onSubmit={(v) => {
          const body = { ...v, code: v.code?.toUpperCase() }
          if (editing === 'new') create.mutate(body, { onSuccess: close })
          else update.mutate({ id: editing.id, ...body }, { onSuccess: close })
        }}
        loading={create.isPending || update.isPending}
      />
    </Card>
  )
}

export default function Subscriptions() {
  const { isAdmin } = useAuth()
  const [tab, setTab] = useState('subs')
  return (
    <div>
      <PageHeader title="Абонементы и тарифы" description="Продажи, заморозки, продления и скидки" />
      <HelpBanner id="subscriptions" title="Как продать абонемент" steps={['Сначала создайте тариф во вкладке «Тарифы» (цена, срок, количество занятий)', 'Нажмите «Продать абонемент», выберите спортсмена и тариф', 'Заморозка, продление и возврат — в карточке абонемента у спортсмена']} />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'subs', label: 'Абонементы', icon: CreditCard },
          { value: 'tariffs', label: 'Тарифы', icon: Ticket },
          ...(isAdmin ? [{ value: 'promo', label: 'Промокоды', icon: Tag }] : []),
        ]}
      />
      {tab === 'subs' && <SubscriptionsTab />}
      {tab === 'tariffs' && <TariffsTab />}
      {tab === 'promo' && <PromoTab />}
    </div>
  )
}
