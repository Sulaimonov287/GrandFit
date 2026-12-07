import { KeyRound, Lock, Pencil, Plus, Trash2, Unlock } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Avatar, Badge, Button, Card, ConfirmDialog, DataTable, FormModal, PageHeader, SearchInput, Select } from '@/components/ui'
import { ROLES, toOptions } from '@/lib/constants'
import { fmtDate } from '@/lib/format'

const ROLE_TONE = { super_admin: 'slate', club_admin: 'violet', manager: 'brand', coach: 'sky', athlete: 'green', parent: 'amber' }
const roleOptions = toOptions({ ...ROLES, super_admin: 'Администратор платформы' })

/** Every account on the platform: create, change role/club/password, block, delete. */
export default function PlatformUsers() {
  const { user: me } = useAuth()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [clubId, setClubId] = useState('')
  const [editing, setEditing] = useState(null)
  const [password, setPassword] = useState(null)
  const [removing, setRemoving] = useState(null)

  const { data: users = [], isLoading } = useApi('platform-users', '/platform/users', { q: q || undefined, role: role || undefined, club_id: clubId || undefined })
  const { data: clubs = [] } = useApi('platform', '/platform/clubs')
  const clubOptions = clubs.map((c) => ({ value: c.id, label: c.name }))

  const opts = (success, after) => ({ invalidate: ['platform-users', 'platform', 'staff'], success, onSuccess: after })
  const save = useApiMutation((b) => (b.id ? api.patch(`/platform/users/${b.id}`, b) : api.post('/platform/users', b)), opts('Сохранено', () => setEditing(null)))
  const setPw = useApiMutation(({ id, password: pw }) => api.patch(`/platform/users/${id}`, { password: pw }), opts('Пароль изменён', () => setPassword(null)))
  const toggle = useApiMutation((u) => api.patch(`/platform/users/${u.id}`, { is_active: !u.is_active }), opts('Доступ изменён'))
  const remove = useApiMutation((u) => api.delete(`/platform/users/${u.id}`), opts('Пользователь удалён', () => setRemoving(null)))

  const isNew = editing === 'new'
  const needsClub = (v) => v.role === 'super_admin'

  return (
    <div>
      <PageHeader
        title="Пользователи"
        description="Все аккаунты платформы: владельцы, менеджеры, тренеры, спортсмены и родители"
        actions={
          <Button icon={Plus} onClick={() => setEditing('new')}>
            Новый пользователь
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <SearchInput value={q} onChange={setQ} placeholder="Имя, email или телефон" className="sm:max-w-sm" />
          <div className="sm:w-56">
            <Select value={role} onChange={(e) => setRole(e.target.value)} placeholder="Все роли" options={roleOptions} />
          </div>
          <div className="sm:w-64">
            <Select value={clubId} onChange={(e) => setClubId(e.target.value)} placeholder="Все клубы" options={clubOptions} />
          </div>
        </div>
        <DataTable
          loading={isLoading}
          rows={users}
          empty="Никого не найдено"
          columns={[
            {
              key: 'full_name',
              header: 'Пользователь',
              sortable: true,
              render: (u) => (
                <div className="flex items-center gap-3">
                  <Avatar name={u.full_name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">
                      {u.full_name} {u.id === me.id && <span className="text-xs text-slate-400">(вы)</span>}
                    </p>
                    <p className="truncate text-xs text-slate-500">{u.email}</p>
                  </div>
                </div>
              ),
            },
            { key: 'role', header: 'Роль', render: (u) => <Badge tone={ROLE_TONE[u.role]}>{u.role === 'super_admin' ? 'Админ платформы' : ROLES[u.role]}</Badge> },
            { key: 'club_name', header: 'Клуб', sortable: true, render: (u) => u.club_name || '—' },
            { key: 'is_active', header: 'Доступ', render: (u) => (u.is_active ? <Badge tone="green" dot>Активен</Badge> : <Badge tone="red">Заблокирован</Badge>) },
            { key: 'created_at', header: 'Создан', sortable: true, render: (u) => fmtDate(u.created_at) },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (u) =>
                u.id !== me.id && (
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" title="Изменить" icon={Pencil} onClick={() => setEditing(u)} />
                    <Button size="icon-sm" variant="ghost" title="Сменить пароль" icon={KeyRound} onClick={() => setPassword(u)} />
                    {u.is_active ? (
                      <Button size="icon-sm" variant="danger-ghost" title="Заблокировать" icon={Lock} onClick={() => toggle.mutate(u)} />
                    ) : (
                      <Button size="icon-sm" variant="ghost" title="Разблокировать" icon={Unlock} onClick={() => toggle.mutate(u)} />
                    )}
                    <Button size="icon-sm" variant="danger-ghost" title="Удалить" icon={Trash2} onClick={() => setRemoving(u)} />
                  </div>
                ),
            },
          ]}
        />
      </Card>

      <FormModal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={isNew ? 'Новый пользователь' : editing?.full_name}
        fields={[
          { name: 'full_name', label: 'ФИО', required: true, span: 2 },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'phone', label: 'Телефон' },
          { name: 'role', label: 'Роль', type: 'select', required: true, default: 'manager', options: roleOptions },
          { name: 'club_id', label: 'Клуб', type: 'select', numeric: true, required: true, options: clubOptions, hidden: needsClub },
          ...(isNew ? [{ name: 'password', label: 'Пароль', type: 'password', required: true, hint: 'Не короче 6 символов' }] : []),
        ]}
        initialValues={isNew ? undefined : editing}
        onSubmit={(v) => save.mutate({ ...v, id: isNew ? undefined : editing.id })}
        loading={save.isPending}
      />
      <FormModal
        open={!!password}
        onClose={() => setPassword(null)}
        title={password ? `Новый пароль: ${password.full_name}` : ''}
        fields={[{ name: 'password', label: 'Новый пароль', type: 'password', required: true, span: 2, hint: 'Не короче 6 символов' }]}
        initialValues={{}}
        submitText="Сменить пароль"
        onSubmit={(v) => setPw.mutate({ id: password.id, password: v.password })}
        loading={setPw.isPending}
      />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing)}
        loading={remove.isPending}
        title={`Удалить ${removing?.full_name ?? ''}?`}
        message="Аккаунт будет удалён навсегда. Его сообщения и уведомления тоже удалятся."
      />
    </div>
  )
}
