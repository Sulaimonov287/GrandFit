import { Building2, DoorOpen, Mail, MapPin, Pencil, Plus, Shapes, Trash2, UserCog } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { useApi, useApiMutation, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, EntityForm, FormModal, PageHeader, Spinner, Tabs } from '@/components/ui'
import { ROLES, SPORT_TYPES, toOptions } from '@/lib/constants'
import { MailSettings } from './MailSettings'

/** Reusable CRUD section: table + create/edit modal + delete confirm. */
function ResourceSection({ resource, url, title, description, fields, columns, invalidate = [], toForm = (x) => x, toBody = (x) => x }) {
  const { data = [], isLoading } = useApi(resource, url)
  const { create, update, remove } = useCrud(resource, url, { invalidate })
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const close = () => setEditing(null)

  return (
    <Card>
      <CardHeader
        title={title}
        description={description}
        action={
          <Button size="sm" icon={Plus} onClick={() => setEditing('new')}>
            Добавить
          </Button>
        }
      />
      <DataTable
        loading={isLoading}
        rows={data}
        columns={[
          ...columns,
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (row) => (
              <div className="flex justify-end gap-1">
                <Button size="icon-sm" variant="ghost" icon={Pencil} onClick={() => setEditing(row)} />
                <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => setDeleting(row)} />
              </div>
            ),
          },
        ]}
      />
      <FormModal
        open={!!editing}
        onClose={close}
        title={editing === 'new' ? `Новый объект · ${title}` : 'Редактирование'}
        fields={fields}
        initialValues={editing !== 'new' && editing ? toForm(editing) : undefined}
        onSubmit={(v) => {
          const body = toBody(v)
          if (editing === 'new') create.mutate(body, { onSuccess: close })
          else update.mutate({ id: editing.id, ...body }, { onSuccess: close })
        }}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Удалить?"
        message={deleting?.name}
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </Card>
  )
}

const DAYS = [
  ['mon', 'Пн'],
  ['tue', 'Вт'],
  ['wed', 'Ср'],
  ['thu', 'Чт'],
  ['fri', 'Пт'],
  ['sat', 'Сб'],
  ['sun', 'Вс'],
]

function ClubProfile() {
  const { refresh, isOwner } = useAuth()
  const { data: club, isLoading } = useApi('club', '/club')
  const save = useApiMutation((b) => api.patch('/club', b), { invalidate: ['club'], success: 'Профиль клуба сохранён', onSuccess: refresh })
  if (isLoading || !club) return <Spinner />
  return (
    <Card>
      <CardHeader title="Профиль клуба" description={`Публичный адрес: /c/${club.slug}`} />
      <div className="px-5 pb-5">
        <EntityForm
          fields={[
            { name: 'name', label: 'Название', required: true, span: 2, disabled: !isOwner },
            { name: 'phone', label: 'Телефон' },
            { name: 'email', label: 'Email', type: 'email' },
            { name: 'website', label: 'Сайт' },
            { name: 'currency', label: 'Валюта', type: 'select', required: true, options: ['TJS', 'USD', 'EUR', 'RUB', 'KZT', 'UZS'].map((c) => ({ value: c, label: c })) },
            { name: 'logo_url', label: 'URL логотипа', span: 2 },
            { name: 'description', label: 'Описание', type: 'textarea', rows: 4 },
          ]}
          initialValues={club}
          onSubmit={(v) => save.mutate(v)}
          loading={save.isPending}
          onCancel={null}
        />
      </div>
    </Card>
  )
}

function Staff() {
  const { user, isOwner } = useAuth()
  const { data = [], isLoading } = useApi('staff', '/staff')
  const [editing, setEditing] = useState(null)
  const create = useApiMutation((b) => api.post('/staff', b), { invalidate: ['staff'], success: 'Сотрудник добавлен', onSuccess: () => setEditing(null) })
  const update = useApiMutation(({ id, ...b }) => api.patch(`/staff/${id}`, b), { invalidate: ['staff'], success: 'Сохранено', onSuccess: () => setEditing(null) })
  const [removing, setRemoving] = useState(null)
  const remove = useApiMutation((u) => api.delete(`/staff/${u.id}`), { invalidate: ['staff', 'coaches'], success: 'Сотрудник удалён', onSuccess: () => setRemoving(null) })
  const roleOptions = toOptions({ club_admin: ROLES.club_admin, manager: ROLES.manager, coach: ROLES.coach })

  return (
    <Card>
      <CardHeader
        title="Сотрудники и доступы"
        description="Роли определяют права: владелец — всё, менеджер — без настроек клуба, тренер — свои группы и посещаемость"
        action={
          isOwner && (
            <Button size="sm" icon={Plus} onClick={() => setEditing('new')}>
              Пригласить
            </Button>
          )
        }
      />
      <DataTable
        loading={isLoading}
        rows={data}
        columns={[
          {
            key: 'name',
            header: 'Сотрудник',
            render: (u) => (
              <div className="flex items-center gap-3">
                <Avatar name={u.full_name} size="sm" />
                <div>
                  <p className="font-medium text-slate-900">
                    {u.full_name} {u.id === user.id && <span className="text-xs text-slate-400">(вы)</span>}
                  </p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </div>
              </div>
            ),
          },
          { key: 'role', header: 'Роль', render: (u) => <Badge tone={u.role === 'club_admin' ? 'violet' : u.role === 'manager' ? 'brand' : 'sky'}>{ROLES[u.role]}</Badge> },
          { key: 'is_active', header: 'Статус', render: (u) => (u.is_active ? <Badge tone="green" dot>Активен</Badge> : <Badge>Отключён</Badge>) },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (u) =>
              isOwner &&
              u.id !== user.id && (
                <div className="flex justify-end gap-1">
                  <Button size="icon-sm" variant="ghost" title="Изменить" icon={Pencil} onClick={() => setEditing(u)} />
                  <Button size="icon-sm" variant="danger-ghost" title="Удалить" icon={Trash2} onClick={() => setRemoving(u)} />
                </div>
              ),
          },
        ]}
      />
      <FormModal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Новый сотрудник' : 'Доступ сотрудника'}
        fields={
          editing === 'new'
            ? [
                { name: 'full_name', label: 'ФИО', required: true, span: 2 },
                { name: 'email', label: 'Email', type: 'email', required: true },
                { name: 'phone', label: 'Телефон' },
                { name: 'role', label: 'Роль', type: 'select', required: true, default: 'manager', options: roleOptions },
                { name: 'password', label: 'Временный пароль', type: 'password', required: true },
              ]
            : [
                { name: 'full_name', label: 'ФИО', required: true, span: 2 },
                { name: 'phone', label: 'Телефон' },
                { name: 'role', label: 'Роль', type: 'select', required: true, options: roleOptions },
                { name: 'is_active', label: 'Доступ разрешён', type: 'checkbox', span: 2 },
              ]
        }
        initialValues={editing !== 'new' ? editing : undefined}
        onSubmit={(v) => (editing === 'new' ? create.mutate(v) : update.mutate({ id: editing.id, ...v }))}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing)}
        loading={remove.isPending}
        title={`Удалить ${removing?.full_name ?? ''}?`}
        message="Аккаунт сотрудника будет удалён, войти он больше не сможет."
      />
    </Card>
  )
}

export default function Settings() {
  const refs = useRefs()
  const [tab, setTab] = useState('club')

  return (
    <div>
      <PageHeader title="Настройки клуба" description="Структура: клуб → филиалы → направления → залы → группы" />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'club', label: 'Клуб', icon: Building2 },
          { value: 'branches', label: 'Филиалы', icon: MapPin, count: refs.branches.length },
          { value: 'directions', label: 'Направления', icon: Shapes, count: refs.directions.length },
          { value: 'halls', label: 'Залы', icon: DoorOpen, count: refs.halls.length },
          { value: 'staff', label: 'Сотрудники', icon: UserCog },
          { value: 'mail', label: 'Почта', icon: Mail },
        ]}
      />

      {tab === 'club' && <ClubProfile />}

      {tab === 'branches' && (
        <ResourceSection
          resource="branches"
          url="/branches"
          title="Филиалы"
          description="Адреса и часы работы"
          fields={[
            { name: 'name', label: 'Название', required: true, span: 2 },
            { name: 'address', label: 'Адрес', span: 2 },
            { name: 'phone', label: 'Телефон' },
            { name: 'is_active', label: 'Активен', type: 'checkbox', default: true },
            ...DAYS.map(([k, label]) => ({ name: `h_${k}`, label: `${label} — часы`, placeholder: '08:00-22:00 или пусто' })),
          ]}
          toForm={(b) => ({ ...b, ...Object.fromEntries(DAYS.map(([k]) => [`h_${k}`, b.opening_hours?.[k] || ''])) })}
          toBody={(v) => {
            const hours = Object.fromEntries(DAYS.map(([k]) => [k, v[`h_${k}`] || null]))
            const rest = Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('h_')))
            return { ...rest, opening_hours: hours }
          }}
          columns={[
            { key: 'name', header: 'Название', render: (b) => <span className="font-medium text-slate-900">{b.name}</span> },
            { key: 'address', header: 'Адрес' },
            { key: 'phone', header: 'Телефон' },
            { key: 'hours', header: 'Пн–Пт', render: (b) => b.opening_hours?.mon || '—' },
            { key: 'is_active', header: '', render: (b) => (b.is_active ? <Badge tone="green" dot>Активен</Badge> : <Badge>Закрыт</Badge>) },
          ]}
        />
      )}

      {tab === 'directions' && (
        <ResourceSection
          resource="directions"
          url="/directions"
          title="Направления спорта"
          description="Тип спорта определяет пресет метрик статистики"
          invalidate={['dashboard']}
          fields={[
            { name: 'name', label: 'Название', required: true, placeholder: 'Бокс' },
            { name: 'sport_type', label: 'Тип', type: 'select', required: true, default: 'other', options: toOptions(SPORT_TYPES) },
            { name: 'color', label: 'Цвет в расписании', type: 'color', default: '#6366f1', span: 2 },
            { name: 'description', label: 'Описание', type: 'textarea' },
            { name: 'is_active', label: 'Активно', type: 'checkbox', default: true },
          ]}
          columns={[
            {
              key: 'name',
              header: 'Направление',
              render: (d) => (
                <span className="flex items-center gap-2.5 font-medium text-slate-900">
                  <span className="size-3 rounded-full" style={{ background: d.color }} /> {d.name}
                </span>
              ),
            },
            { key: 'sport_type', header: 'Тип', render: (d) => <Badge tone="brand">{SPORT_TYPES[d.sport_type]}</Badge> },
            { key: 'description', header: 'Описание', render: (d) => d.description || '—' },
          ]}
        />
      )}

      {tab === 'halls' && (
        <ResourceSection
          resource="halls"
          url="/halls"
          title="Залы"
          description="Вместимость и инвентарь"
          fields={[
            { name: 'name', label: 'Название', required: true },
            { name: 'branch_id', label: 'Филиал', type: 'select', numeric: true, required: true, options: refs.branchOptions },
            { name: 'capacity', label: 'Вместимость', type: 'number', required: true, default: 20, min: 1 },
            { name: 'is_active', label: 'Активен', type: 'checkbox', default: true },
            { name: 'equipment', label: 'Инвентарь', type: 'tags', span: 2, hint: 'Через запятую: Ринг, Груши, Лапы' },
          ]}
          columns={[
            { key: 'name', header: 'Зал', render: (h) => <span className="font-medium text-slate-900">{h.name}</span> },
            { key: 'branch', header: 'Филиал', render: (h) => refs.branchById[h.branch_id]?.name },
            { key: 'capacity', header: 'Мест', align: 'right' },
            {
              key: 'equipment',
              header: 'Инвентарь',
              render: (h) => (
                <div className="flex flex-wrap gap-1">
                  {h.equipment.map((e) => (
                    <Badge key={e}>{e}</Badge>
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'staff' && <Staff />}
      {tab === 'mail' && <MailSettings />}
    </div>
  )
}
