import { Check, Inbox, LogIn, Lock, Mail, Pencil, Phone, Plus, Trash2, Unlock, UserRound, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, FormModal, Input, PageHeader, SearchInput, StatusBadge, Tabs } from '@/components/ui'
import { CLUB_STATUS, toOptions } from '@/lib/constants'
import { fmtDate, pluralize } from '@/lib/format'

const APP_STATUS = {
  pending: { label: 'На проверке', tone: 'amber' },
  approved: { label: 'Одобрена', tone: 'green' },
  rejected: { label: 'Отклонена', tone: 'red' },
}

function ClubApplications({ apps, loading, onApprove, onReject, busyId }) {
  if (loading) return <Card className="p-10 text-center text-sm text-slate-400">Загрузка…</Card>
  if (apps.length === 0)
    return (
      <Card className="p-10 text-center">
        <Inbox className="mx-auto size-8 text-slate-300" />
        <p className="mt-3 font-semibold text-slate-800">Заявок пока нет</p>
        <p className="mt-1 text-sm text-slate-500">Новые клубы появятся здесь после регистрации на сайте.</p>
      </Card>
    )
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {apps.map((a) => (
        <Card key={a.id} className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display truncate text-lg font-bold text-slate-900">{a.club_name}</p>
              <p className="text-sm text-slate-500">
                {[a.city, a.sports].filter(Boolean).join(' · ') || 'Город и виды спорта не указаны'}
              </p>
            </div>
            <StatusBadge map={APP_STATUS} value={a.status} />
          </div>
          <div className="mt-4 space-y-1.5 text-sm text-slate-600">
            <p className="flex items-center gap-2"><UserRound className="size-4 text-slate-400" /> {a.owner_name}</p>
            <p className="flex items-center gap-2"><Mail className="size-4 text-slate-400" /> {a.email}</p>
            {a.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-slate-400" /> {a.phone}</p>}
          </div>
          {a.message && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{a.message}</p>}
          {a.reject_reason && <p className="mt-3 text-sm text-rose-600">Причина отказа: {a.reject_reason}</p>}
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">Подана {fmtDate(a.created_at)}{a.reviewed_at ? ` · рассмотрена ${fmtDate(a.reviewed_at)}` : ''}</span>
            {a.status === 'pending' && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={X} onClick={() => onReject(a)} disabled={busyId === a.id}>
                  Отклонить
                </Button>
                <Button size="sm" icon={Check} onClick={() => onApprove(a)} loading={busyId === a.id}>
                  Одобрить
                </Button>
              </div>
            )}
          </div>
        </Card>
      ))}
    </div>
  )
}

export default function PlatformClubs() {
  const navigate = useNavigate()
  const { actAsClub } = useAuth()
  const [tab, setTab] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const { data: apps = [], isLoading: appsLoading } = useApi('club-applications', '/platform/club-applications')
  const pendingApps = apps.filter((a) => a.status === 'pending').length
  const current = tab ?? (pendingApps > 0 ? 'applications' : 'clubs')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)
  const [plan, setPlan] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [confirmName, setConfirmName] = useState('')
  const [removingPlan, setRemovingPlan] = useState(null)
  const { data: clubs = [], isLoading } = useApi('platform', '/platform/clubs', { q: q || undefined })
  const { data: plans = [] } = useApi('platform', '/platform/plans')

  const updateClub = useApiMutation(({ id, ...b }) => api.patch(`/platform/clubs/${id}`, b), {
    invalidate: ['platform'],
    success: 'Клуб обновлён',
    onSuccess: () => setEditing(null),
  })
  const savePlan = useApiMutation((b) => (b.id ? api.patch(`/platform/plans/${b.id}`, b) : api.post('/platform/plans', b)), {
    invalidate: ['platform'],
    success: 'Тариф сохранён',
    onSuccess: () => setPlan(null),
  })

  const removeClub = useApiMutation((c) => api.delete(`/platform/clubs/${c.id}`), {
    invalidate: ['platform', 'platform-users', 'club-applications'],
    success: (c) => `Клуб «${c.name}» удалён`,
    onSuccess: () => setRemoving(null),
  })
  const removePlan = useApiMutation((p) => api.delete(`/platform/plans/${p.id}`), {
    invalidate: ['platform'],
    success: 'Тариф удалён',
    onSuccess: () => setRemovingPlan(null),
  })

  const approve = useApiMutation((a) => api.post(`/platform/club-applications/${a.id}/approve`), {
    invalidate: ['club-applications', 'platform'],
    success: (a) => `Клуб «${a.club_name}» открыт — владелец может войти`,
  })
  const reject = useApiMutation(({ id, reason }) => api.post(`/platform/club-applications/${id}/reject`, { reason: reason || null }), {
    invalidate: ['club-applications', 'platform'],
    success: 'Заявка отклонена',
    onSuccess: () => setRejecting(null),
  })

  const enter = (club) => {
    actAsClub(club.id)
    navigate('/')
  }

  return (
    <div>
      <PageHeader title="Клубы и SaaS-тарифы" description="Реестр клиентов платформы, подписки и блокировки" />
      <Tabs
        className="mb-6"
        value={current}
        onChange={setTab}
        tabs={[
          { value: 'applications', label: 'Заявки', count: pendingApps },
          { value: 'clubs', label: 'Клубы', count: clubs.length },
          { value: 'plans', label: 'SaaS-тарифы', count: plans.length },
        ]}
      />
      {current === 'applications' && (
        <ClubApplications apps={apps} loading={appsLoading} onApprove={(a) => approve.mutate(a)} onReject={setRejecting} busyId={approve.isPending ? approve.variables?.id : null} />
      )}
      {current === 'clubs' && (
        <Card>
          <div className="border-b border-slate-100 p-4">
            <SearchInput value={q} onChange={setQ} placeholder="Поиск клуба" className="max-w-sm" />
          </div>
          <DataTable
            loading={isLoading}
            rows={clubs}
            columns={[
              {
                key: 'name',
                header: 'Клуб',
                sortable: true,
                render: (c) => (
                  <div>
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.email || c.slug}</p>
                  </div>
                ),
              },
              { key: 'status', header: 'Статус', render: (c) => <StatusBadge map={CLUB_STATUS} value={c.status} /> },
              { key: 'plan_name', header: 'Тариф', render: (c) => (c.plan_name ? <Badge tone="brand">{c.plan_name}</Badge> : '—') },
              { key: 'plan_expires_at', header: 'Оплачен до', render: (c) => (c.plan_expires_at ? fmtDate(c.plan_expires_at) : '—') },
              { key: 'athletes_count', header: 'Спортсменов', align: 'right', sortable: true },
              { key: 'users_count', header: 'Пользователей', align: 'right' },
              { key: 'created_at', header: 'Регистрация', sortable: true, render: (c) => fmtDate(c.created_at) },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (c) => (
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" title="Войти в клуб" icon={LogIn} onClick={() => enter(c)} />
                    <Button size="icon-sm" variant="ghost" title="Изменить" icon={Pencil} onClick={() => setEditing(c)} />
                    {c.status === 'suspended' ? (
                      <Button size="icon-sm" variant="ghost" title="Разблокировать" icon={Unlock} onClick={() => updateClub.mutate({ id: c.id, status: 'active' })} />
                    ) : (
                      <Button size="icon-sm" variant="danger-ghost" title="Заблокировать" icon={Lock} onClick={() => updateClub.mutate({ id: c.id, status: 'suspended' })} />
                    )}
                    <Button size="icon-sm" variant="danger-ghost" title="Удалить клуб" icon={Trash2} onClick={() => { setConfirmName(''); setRemoving(c) }} />
                  </div>
                ),
              },
            ]}
          />
        </Card>
      )}
      {current === 'plans' && (
        <Card>
          <CardHeader
            title="SaaS-тарифы"
            action={
              <Button size="sm" icon={Plus} onClick={() => setPlan({})}>
                Новый тариф
              </Button>
            }
          />
          <DataTable
            rows={plans}
            onRowClick={setPlan}
            columns={[
              { key: 'name', header: 'Тариф', render: (p) => <span className="font-semibold">{p.name}</span> },
              { key: 'price_month', header: 'Цена / мес', render: (p) => `$${p.price_month}` },
              { key: 'max_athletes', header: 'Лимит спортсменов', render: (p) => p.max_athletes ?? '∞' },
              { key: 'max_branches', header: 'Лимит филиалов', render: (p) => p.max_branches ?? '∞' },
              { key: 'features', header: 'Функции', render: (p) => p.features.join(', ') },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (p) => (
                  <Button size="icon-sm" variant="danger-ghost" title="Удалить тариф" icon={Trash2} onClick={(e) => { e.stopPropagation(); setRemovingPlan(p) }} />
                ),
              },
            ]}
          />
        </Card>
      )}

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removeClub.mutate(removing)}
        disabled={confirmName.trim() !== removing?.name}
        loading={removeClub.isPending}
        title={`Удалить клуб «${removing?.name ?? ''}»?`}
        message={
          <span className="block space-y-3 text-center">
            <span className="block">
              Удалятся все данные клуба: {removing?.users_count ?? 0} {pluralize(removing?.users_count ?? 0, ['аккаунт', 'аккаунта', 'аккаунтов'])}, {removing?.athletes_count ?? 0} {pluralize(removing?.athletes_count ?? 0, ['спортсмен', 'спортсмена', 'спортсменов'])}, группы, расписание, оплаты. Отменить нельзя.
            </span>
            <span className="block text-left text-xs font-medium text-slate-600">Введите название клуба для подтверждения</span>
            <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={removing?.name} />
          </span>
        }
        confirmText="Удалить навсегда"
      />
      <ConfirmDialog
        open={!!removingPlan}
        onClose={() => setRemovingPlan(null)}
        onConfirm={() => removePlan.mutate(removingPlan)}
        loading={removePlan.isPending}
        title={`Удалить тариф «${removingPlan?.name ?? ''}»?`}
        message="Клубы на этом тарифе останутся без тарифа — назначьте им другой."
      />
      <FormModal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Отклонить «${rejecting.club_name}»` : ''}
        fields={[{ name: 'reason', label: 'Причина (увидит заявитель)', type: 'textarea', span: 2 }]}
        initialValues={{}}
        submitText="Отклонить"
        onSubmit={(v) => reject.mutate({ id: rejecting.id, reason: v.reason })}
        loading={reject.isPending}
      />
      <FormModal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.name}
        fields={[
          { name: 'status', label: 'Статус', type: 'select', required: true, options: toOptions(CLUB_STATUS) },
          { name: 'plan_id', label: 'Тариф', type: 'select', numeric: true, options: plans.map((p) => ({ value: p.id, label: p.name })) },
          { name: 'plan_expires_at', label: 'Оплачен до', type: 'date' },
        ]}
        initialValues={editing}
        onSubmit={(v) => updateClub.mutate({ id: editing.id, ...v })}
        loading={updateClub.isPending}
      />
      <FormModal
        open={!!plan}
        onClose={() => setPlan(null)}
        title={plan?.id ? 'Тариф платформы' : 'Новый тариф'}
        fields={[
          { name: 'name', label: 'Название', required: true },
          { name: 'price_month', label: 'Цена / мес ($)', type: 'number', required: true, min: 0, step: '0.01' },
          { name: 'max_athletes', label: 'Лимит спортсменов', type: 'number', min: 1 },
          { name: 'max_branches', label: 'Лимит филиалов', type: 'number', min: 1 },
          { name: 'features', label: 'Функции', type: 'tags', span: 2 },
          { name: 'is_active', label: 'Активен', type: 'checkbox', default: true },
        ]}
        initialValues={plan}
        onSubmit={(v) => savePlan.mutate({ ...v, id: plan?.id })}
        loading={savePlan.isPending}
      />
    </div>
  )
}
