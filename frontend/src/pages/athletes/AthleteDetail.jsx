import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Cake,
  CreditCard,
  Mail,
  KeyRound,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  QrCode,
  RotateCw,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { AthleteStats } from '@/components/AthleteStats'
import { PlansBoard } from '../plans/PlansBoard'
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  FormModal,
  KeyValue,
  Modal,
  Spinner,
  StatusBadge,
  Tabs,
} from '@/components/ui'
import { ATTENDANCE, EVENT_KINDS, PAYMENT_METHODS, toOptions } from '@/lib/constants'
import { age, fmtDate, fmtDateTime, money } from '@/lib/format'
import { athleteFields } from './athleteFields'
import { SellSubscriptionModal, SubscriptionCard } from './subscriptionUi'

const INV = ['athlete', 'athletes']

export default function AthleteDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const refs = useRefs()
  const [tab, setTab] = useState('overview')
  const [modal, setModal] = useState(null)
  const close = () => setModal(null)

  const { data: a, isLoading } = useApi('athlete', `/athletes/${id}`)
  const { data: subs = [] } = useApi('subscriptions', `/athletes/${id}/subscriptions`)
  const { data: groups = [] } = useApi('athlete', `/athletes/${id}/groups`)
  const { data: attendance = [] } = useApi('athlete', `/athletes/${id}/attendance`, null, { enabled: tab === 'attendance' })
  const { data: payments = [] } = useApi('payments', `/athletes/${id}/payments`, null, { enabled: tab === 'payments' })
  const { data: events = [] } = useApi('athlete', `/athletes/${id}/events`)

  const update = useApiMutation((body) => api.patch(`/athletes/${id}`, body), { invalidate: INV, success: 'Сохранено', onSuccess: close })
  const archive = useApiMutation(() => api.post(`/athletes/${id}/${a?.status === 'active' ? 'archive' : 'restore'}`), {
    invalidate: INV,
    success: (r) => (r.status === 'archived' ? 'Перенесён в архив' : 'Восстановлен'),
  })
  const addParent = useApiMutation((body) => api.post(`/athletes/${id}/parents`, body), { invalidate: INV, success: 'Родитель привязан', onSuccess: close })
  const removeParent = useApiMutation((uid) => api.delete(`/athletes/${id}/parents/${uid}`), { invalidate: INV, success: 'Связь удалена' })
  const addEvent = useApiMutation((body) => api.post(`/athletes/${id}/events`, body), { invalidate: INV, success: 'Добавлено', onSuccess: close })
  const delEvent = useApiMutation((eid) => api.delete(`/athletes/${id}/events/${eid}`), { invalidate: INV })
  const createAccount = useApiMutation((body) => api.post(`/athletes/${id}/account`, body), {
    invalidate: INV,
    success: 'Личный кабинет создан — передайте спортсмену email и пароль',
    onSuccess: close,
  })
  const regenQr = useApiMutation(() => api.post(`/athletes/${id}/regenerate-qr`), { invalidate: INV, success: 'Новый QR-код создан' })
  const pay = useApiMutation((body) => api.post('/finance/payments', body), {
    invalidate: ['payments', 'subscriptions', 'athletes', 'dashboard'],
    success: 'Оплата принята',
    onSuccess: close,
  })

  if (isLoading || !a) return <Spinner />

  const activeSubs = subs.filter((s) => ['active', 'frozen'].includes(s.status))
  const archivedSubs = subs.filter((s) => !['active', 'frozen'].includes(s.status))
  const debt = subs.filter((s) => s.status !== 'cancelled').reduce((sum, s) => sum + s.debt, 0)
  const medExpired = a.medical_cert_until && new Date(a.medical_cert_until) < new Date()

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/athletes')} className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Все спортсмены
      </button>

      {/* Header */}
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6">
          {/* row 1: identity */}
          <div className="flex items-center gap-4 sm:gap-5">
            <Avatar name={a.full_name} src={a.photo_url} size="xl" className="shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-2xl leading-tight font-extrabold tracking-[-0.03em] break-words text-slate-900 sm:text-[28px]">{a.full_name}</h1>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {a.user_id ? <Badge tone="green" dot>Есть кабинет</Badge> : <Badge>Без кабинета</Badge>}
                {a.status === 'archived' && <Badge>В архиве</Badge>}
                {medExpired && <Badge tone="red">Мед. справка просрочена</Badge>}
              </div>
            </div>
          </div>

          {/* row 2: facts — each chip never breaks inside */}
          {(a.birth_date || a.phone || a.email) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {[
                a.birth_date && [Cake, `${age(a.birth_date)} лет · ${fmtDate(a.birth_date)}`],
                a.phone && [Phone, a.phone],
                a.email && [Mail, a.email],
              ]
                .filter(Boolean)
                .map(([Icon, text]) => (
                  <span key={text} className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm whitespace-nowrap text-slate-600 ring-1 ring-slate-200/70">
                    <Icon className="size-4 shrink-0 text-slate-400" />
                    <span className="truncate">{text}</span>
                  </span>
                ))}
            </div>
          )}

          {/* row 3: actions */}
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
            {a.user_id ? (
              <Button variant="secondary" icon={MessageCircle} onClick={() => navigate(`/chat?user=${a.user_id}`)}>
                Написать
              </Button>
            ) : (
              <Button variant="secondary" icon={KeyRound} onClick={() => setModal('account')}>
                Создать кабинет
              </Button>
            )}
            <Button variant="secondary" icon={QrCode} onClick={() => setModal('qr')}>
              QR
            </Button>
            <Button variant="secondary" icon={Pencil} onClick={() => setModal('edit')}>
              Изменить
            </Button>
            <Button variant="ghost" icon={a.status === 'active' ? Archive : ArchiveRestore} loading={archive.isPending} onClick={() => archive.mutate()}>
              {a.status === 'active' ? 'В архив' : 'Восстановить'}
            </Button>
            <Button icon={CreditCard} className="w-full sm:ml-auto sm:w-auto" onClick={() => setModal('sell')}>
              Продать абонемент
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 border-t border-slate-100 md:grid-cols-4">
          {[
            ['Активных абонементов', activeSubs.length],
            ['Осталось занятий', activeSubs.find((s) => s.visits_left != null)?.visits_left ?? (activeSubs.length ? '∞' : '—')],
            ['Групп', groups.length],
            ['Долг', debt > 0 ? <span className="text-rose-600">{money(debt)}</span> : '—'],
          ].map(([label, value]) => (
            <div key={label} className="border-slate-100 px-6 py-4 not-last:border-r">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      </Card>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Обзор' },
          { value: 'subscriptions', label: 'Абонементы', count: subs.length },
          { value: 'attendance', label: 'Посещения' },
          { value: 'payments', label: 'Платежи' },
          { value: 'plans', label: 'Тренировки и питание' },
          { value: 'stats', label: 'Статистика' },
          { value: 'history', label: 'История', count: events.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Профиль" />
            <div className="grid grid-cols-1 gap-x-8 divide-slate-100 px-5 pb-4 md:grid-cols-2">
              <div className="divide-y divide-slate-100">
                <KeyValue label="Пол">{a.gender === 'male' ? 'Мужской' : a.gender === 'female' ? 'Женский' : null}</KeyValue>
                <KeyValue label="Филиал">{refs.branchById[a.branch_id]?.name}</KeyValue>
                <KeyValue label="Цель">{a.goal}</KeyValue>
              </div>
              <div className="divide-y divide-slate-100">
                <KeyValue label="Мед. справка до">{a.medical_cert_until && fmtDate(a.medical_cert_until)}</KeyValue>
                <KeyValue label="В клубе с">{fmtDate(a.created_at)}</KeyValue>
                <KeyValue label="Мед. заметки">{a.medical_notes}</KeyValue>
              </div>
            </div>
            <div className="border-t border-slate-100 px-5 py-4">
              <p className="mb-2 text-sm font-semibold text-slate-800">Группы</p>
              <div className="flex flex-wrap gap-2">
                {groups.length === 0 && <span className="text-sm text-slate-400">Не состоит в группах</span>}
                {groups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => navigate(`/groups/${g.id}`)}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-brand-300"
                  >
                    <span className="size-2 rounded-full" style={{ background: refs.directionById[g.direction_id]?.color }} />
                    {g.name}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Родители"
              action={
                <Button size="xs" variant="secondary" icon={UserPlus} onClick={() => setModal('parent')}>
                  Добавить
                </Button>
              }
            />
            <div className="px-3 pb-3">
              {a.parents.length === 0 && <p className="px-2 py-4 text-sm text-slate-400">Родители не привязаны</p>}
              {a.parents.map((p) => (
                <div key={p.id} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                  <Avatar name={p.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{p.full_name}</p>
                    <p className="truncate text-xs text-slate-500">{p.phone || p.email}</p>
                  </div>
                  <button
                    onClick={() => removeParent.mutate(p.id)}
                    className="cursor-pointer rounded-md p-1.5 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'subscriptions' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button icon={Plus} onClick={() => setModal('sell')}>
              Новый абонемент
            </Button>
          </div>
          {subs.length === 0 && (
            <Card>
              <EmptyState icon={CreditCard} title="Абонементов нет" description="Оформите первый абонемент" />
            </Card>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {activeSubs.map((s) => (
              <SubscriptionCard key={s.id} sub={s} />
            ))}
          </div>
          {archivedSubs.length > 0 && (
            <>
              <p className="pt-2 text-sm font-semibold text-slate-500">История абонементов</p>
              <div className="grid grid-cols-1 gap-4 opacity-80 lg:grid-cols-2">
                {archivedSubs.map((s) => (
                  <SubscriptionCard key={s.id} sub={s} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'attendance' && (
        <Card>
          <DataTable
            dense
            rows={attendance}
            columns={[
              { key: 'checked_at', header: 'Дата', render: (r) => fmtDateTime(r.checked_at) },
              { key: 'status', header: 'Статус', render: (r) => <StatusBadge map={ATTENDANCE} value={r.status} /> },
              { key: 'method', header: 'Способ', render: (r) => (r.method === 'qr' ? <Badge tone="violet">QR</Badge> : 'Вручную') },
              { key: 'session', header: 'Занятие', render: (r) => (r.session_id ? `#${r.session_id}` : 'Свободное посещение') },
              { key: 'sub', header: 'Списано', render: (r) => (r.subscription_id ? <Badge tone="green">С абонемента</Badge> : <span className="text-slate-400">—</span>) },
            ]}
          />
        </Card>
      )}

      {tab === 'payments' && (
        <Card>
          <CardHeader
            title="Платежи"
            action={
              <Button size="sm" icon={Plus} onClick={() => setModal('pay')}>
                Принять оплату
              </Button>
            }
          />
          <DataTable
            dense
            rows={payments}
            columns={[
              { key: 'paid_at', header: 'Дата', render: (r) => fmtDateTime(r.paid_at) },
              { key: 'kind', header: 'Тип', render: (r) => (r.kind === 'income' ? <Badge tone="green">Оплата</Badge> : <Badge tone="red">Возврат</Badge>) },
              { key: 'method', header: 'Способ', render: (r) => PAYMENT_METHODS[r.method] },
              { key: 'note', header: 'Комментарий', render: (r) => r.note || '—' },
              {
                key: 'amount',
                header: 'Сумма',
                align: 'right',
                render: (r) => <span className="font-semibold tabular-nums">{r.kind === 'refund' ? '−' : ''}{money(r.amount)}</span>,
              },
            ]}
          />
        </Card>
      )}

      {tab === 'plans' && <PlansBoard athleteId={Number(id)} />}
      {tab === 'stats' && <AthleteStats athleteId={Number(id)} />}

      {tab === 'history' && (
        <Card>
          <CardHeader
            title="История"
            description="Достижения, травмы и заметки"
            action={
              <Button size="sm" icon={Plus} onClick={() => setModal('event')}>
                Добавить
              </Button>
            }
          />
          <div className="px-5 pb-5">
            {events.length === 0 && <EmptyState title="Записей нет" />}
            <ol className="relative space-y-5 border-l-2 border-slate-100 pl-6">
              {events.map((e) => (
                <li key={e.id} className="group relative">
                  <span
                    className="absolute top-1 -left-[31px] size-3.5 rounded-full ring-4 ring-white"
                    style={{ background: e.kind === 'achievement' ? '#f59e0b' : e.kind === 'injury' ? '#f43f5e' : '#94a3b8' }}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-slate-900">{e.title}</p>
                        <StatusBadge map={EVENT_KINDS} value={e.kind} />
                      </div>
                      {e.description && <p className="mt-0.5 text-sm text-slate-600">{e.description}</p>}
                      <p className="mt-1 text-xs text-slate-400">{fmtDate(e.event_date)}</p>
                    </div>
                    <button onClick={() => delEvent.mutate(e.id)} className="cursor-pointer p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Card>
      )}

      {/* Modals */}
      <SellSubscriptionModal open={modal === 'sell'} onClose={close} athleteId={a.id} />
      <FormModal open={modal === 'edit'} onClose={close} title="Редактирование" size="lg" fields={athleteFields(refs)} initialValues={a} onSubmit={(v) => update.mutate(v)} loading={update.isPending} />
      <FormModal
        open={modal === 'parent'}
        onClose={close}
        title="Привязать родителя"
        description="Если пользователь с этим email уже есть — он будет привязан. Иначе будет создан кабинет родителя."
        fields={[
          { name: 'full_name', label: 'ФИО', required: true, span: 2 },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'phone', label: 'Телефон' },
          { name: 'password', label: 'Пароль (для нового)', type: 'password', span: 2 },
        ]}
        onSubmit={(v) => addParent.mutate(v)}
        loading={addParent.isPending}
      />
      <FormModal
        open={modal === 'event'}
        onClose={close}
        title="Новая запись в истории"
        fields={[
          { name: 'kind', label: 'Тип', type: 'select', required: true, default: 'achievement', options: toOptions(EVENT_KINDS) },
          { name: 'event_date', label: 'Дата', type: 'date', required: true, default: new Date().toISOString().slice(0, 10) },
          { name: 'title', label: 'Заголовок', required: true, span: 2 },
          { name: 'description', label: 'Описание', type: 'textarea' },
        ]}
        onSubmit={(v) => addEvent.mutate(v)}
        loading={addEvent.isPending}
      />
      <FormModal
        open={modal === 'pay'}
        onClose={close}
        title="Приём оплаты"
        size="sm"
        fields={[
          {
            name: 'subscription_id',
            label: 'За абонемент',
            type: 'select',
            numeric: true,
            options: subs.filter((s) => s.debt > 0).map((s) => ({ value: s.id, label: `${s.tariff.name} · долг ${money(s.debt)}` })),
            placeholder: 'Без привязки',
          },
          { name: 'amount', label: 'Сумма', type: 'number', required: true, step: '0.01', min: 0.01 },
          { name: 'method', label: 'Способ', type: 'select', required: true, default: 'cash', options: toOptions(PAYMENT_METHODS) },
          { name: 'note', label: 'Комментарий' },
        ]}
        onSubmit={(v) => pay.mutate({ ...v, athlete_id: a.id })}
        loading={pay.isPending}
      />
      <FormModal
        open={modal === 'account'}
        onClose={close}
        title="Личный кабинет спортсмена"
        description="Спортсмен сможет входить, видеть расписание своей группы, QR-код, «Мой день» и писать тренеру"
        size="sm"
        fields={[
          { name: 'email', label: 'Email для входа', type: 'email', required: true, span: 2, default: a.email || '' },
          { name: 'password', label: 'Пароль (мин. 6 символов)', type: 'password', required: true, span: 2 },
        ]}
        onSubmit={(v) => createAccount.mutate(v)}
        loading={createAccount.isPending}
        submitText="Создать доступ"
      />
      <Modal open={modal === 'qr'} onClose={close} title="QR-код спортсмена" description="Покажите на рецепции для отметки посещения" size="sm">
        <div className="flex flex-col items-center gap-4">
          <div className="rounded-2xl border border-slate-200 p-5">
            <QRCodeSVG value={`GF:${a.qr_token}`} size={220} level="M" />
          </div>
          <p className="font-mono text-xs text-slate-400">{a.qr_token}</p>
          <Button variant="secondary" icon={RotateCw} loading={regenQr.isPending} onClick={() => regenQr.mutate()}>
            Перевыпустить
          </Button>
        </div>
      </Modal>
    </div>
  )
}
