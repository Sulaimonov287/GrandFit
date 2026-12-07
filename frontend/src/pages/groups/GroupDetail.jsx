import { ArrowLeft, ArrowRightLeft, CalendarPlus, Crown, Pencil, Trash2, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, FormModal, KeyValue, Select, Spinner } from '@/components/ui'
import { GROUP_LEVELS, MEMBER_ROLES, toOptions, WEEKDAYS } from '@/lib/constants'
import { age, fmtDate, isoDate } from '@/lib/format'
import { groupFields } from './groupFields'

const ROLE_TONE = { captain: 'amber', main: 'green', reserve: 'slate', member: 'brand' }

export default function GroupDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const refs = useRefs()
  const [modal, setModal] = useState(null)
  const [transfer, setTransfer] = useState(null)
  const close = () => setModal(null)
  const { data: g, isLoading } = useApi('groups', `/groups/${id}`)
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: modal === 'add' })

  const inv = ['groups', 'athletes']
  const update = useApiMutation((b) => api.patch(`/groups/${id}`, b), { invalidate: inv, success: 'Сохранено', onSuccess: close })
  const remove = useApiMutation(() => api.delete(`/groups/${id}`), { invalidate: inv, success: 'Группа удалена', onSuccess: () => navigate('/groups') })
  const addMember = useApiMutation((b) => api.post(`/groups/${id}/members`, b), { invalidate: inv, success: 'Добавлен в группу', onSuccess: close })
  const updMember = useApiMutation(({ mid, ...b }) => api.patch(`/groups/${id}/members/${mid}`, b), { invalidate: inv })
  const delMember = useApiMutation((mid) => api.delete(`/groups/${id}/members/${mid}`), { invalidate: inv, success: 'Удалён из группы' })
  const doTransfer = useApiMutation((b) => api.post(`/groups/${id}/transfer`, b), { invalidate: inv, success: 'Переведён', onSuccess: () => setTransfer(null) })
  const bulk = useApiMutation((b) => api.post('/sessions/bulk', b), {
    invalidate: ['sessions'],
    success: (r) => `Создано занятий: ${r.created}${r.skipped.length ? `, пропущено из-за конфликтов: ${r.skipped.length}` : ''}`,
    onSuccess: close,
  })

  const memberIds = useMemo(() => new Set(g?.members.map((m) => m.athlete_id)), [g])
  if (isLoading || !g) return <Spinner />
  const dir = refs.directionById[g.direction_id]
  const roleOptions = toOptions(MEMBER_ROLES).filter((o) => g.is_team || o.value === 'member')

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/groups')} className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Все группы
      </button>

      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: dir?.color }}>
            {dir?.name} · {GROUP_LEVELS[g.level]}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{g.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={CalendarPlus} onClick={() => setModal('schedule')}>
            Расписание
          </Button>
          <Button variant="secondary" icon={Pencil} onClick={() => setModal('edit')}>
            Изменить
          </Button>
          <Button variant="danger-ghost" icon={Trash2} onClick={() => setModal('delete')} />
          <Button icon={UserPlus} onClick={() => setModal('add')} disabled={g.members_count >= g.capacity}>
            Добавить участника
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={g.is_team ? 'Состав команды' : 'Участники'} description={`${g.members_count} из ${g.capacity} мест`} />
          <DataTable
            rows={g.members}
            columns={[
              {
                key: 'name',
                header: 'Спортсмен',
                sortable: true,
                sortValue: (m) => m.athlete.full_name,
                render: (m) => (
                  <button onClick={() => navigate(`/athletes/${m.athlete_id}`)} className="flex cursor-pointer items-center gap-3 text-left">
                    <Avatar name={m.athlete.full_name} size="sm" />
                    <div>
                      <p className="flex items-center gap-1.5 font-medium text-slate-900 hover:text-brand-700">
                        {m.athlete.full_name}
                        {m.role === 'captain' && <Crown className="size-3.5 text-amber-500" />}
                      </p>
                      <p className="text-xs text-slate-500">{m.athlete.birth_date ? `${age(m.athlete.birth_date)} лет` : ''}</p>
                    </div>
                  </button>
                ),
              },
              ...(g.is_team
                ? [
                    {
                      key: 'jersey',
                      header: '№',
                      render: (m) => (
                        <input
                          defaultValue={m.jersey_number ?? ''}
                          onBlur={(e) => {
                            const v = e.target.value === '' ? null : Number(e.target.value)
                            if (v !== m.jersey_number) updMember.mutate({ mid: m.id, jersey_number: v })
                          }}
                          className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-center text-sm"
                        />
                      ),
                    },
                  ]
                : []),
              {
                key: 'role',
                header: 'Роль',
                render: (m) =>
                  g.is_team ? (
                    <div className="w-44">
                      <Select value={m.role} onChange={(e) => updMember.mutate({ mid: m.id, role: e.target.value })} options={roleOptions} className="py-1.5" />
                    </div>
                  ) : (
                    <Badge tone={ROLE_TONE[m.role]}>{MEMBER_ROLES[m.role]}</Badge>
                  ),
              },
              { key: 'joined', header: 'В группе с', render: (m) => fmtDate(m.joined_at) },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (m) => (
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" title="Перевести" icon={ArrowRightLeft} onClick={() => setTransfer(m)} />
                    <Button size="icon-sm" variant="danger-ghost" title="Удалить" icon={Trash2} onClick={() => delMember.mutate(m.id)} />
                  </div>
                ),
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="Информация" />
          <div className="divide-y divide-slate-100 px-5 pb-4">
            <KeyValue label="Тренер">{refs.coachById[g.coach_id]?.full_name}</KeyValue>
            <KeyValue label="Филиал">{refs.branchById[g.branch_id]?.name}</KeyValue>
            <KeyValue label="Зал">{refs.hallById[g.hall_id]?.name}</KeyValue>
            <KeyValue label="Возраст">{g.age_min || g.age_max ? `${g.age_min ?? 0}–${g.age_max ?? '∞'}` : 'Любой'}</KeyValue>
            <KeyValue label="Тип">{g.is_team ? 'Команда' : 'Группа'}</KeyValue>
            <KeyValue label="Описание">{g.description}</KeyValue>
          </div>
        </Card>
      </div>

      <FormModal open={modal === 'edit'} onClose={close} title="Редактирование группы" size="lg" fields={groupFields(refs)} initialValues={g} onSubmit={(v) => update.mutate(v)} loading={update.isPending} />
      <FormModal
        open={modal === 'add'}
        onClose={close}
        title="Добавить участника"
        size="sm"
        fields={[
          {
            name: 'athlete_id',
            label: 'Спортсмен',
            type: 'select',
            numeric: true,
            required: true,
            span: 2,
            options: athletes.filter((a) => !memberIds.has(a.id)).map((a) => ({ value: a.id, label: a.full_name })),
          },
          { name: 'role', label: 'Роль', type: 'select', required: true, default: 'member', options: roleOptions, span: 2 },
        ]}
        onSubmit={(v) => addMember.mutate(v)}
        loading={addMember.isPending}
        submitText="Добавить"
      />
      <FormModal
        open={!!transfer}
        onClose={() => setTransfer(null)}
        title="Перевод в другую группу"
        description={transfer?.athlete.full_name}
        size="sm"
        fields={[
          {
            name: 'to_group_id',
            label: 'Целевая группа',
            type: 'select',
            numeric: true,
            required: true,
            span: 2,
            options: refs.groupOptions.filter((o) => o.value !== g.id),
          },
        ]}
        onSubmit={(v) => doTransfer.mutate({ ...v, athlete_id: transfer.athlete_id })}
        loading={doTransfer.isPending}
        submitText="Перевести"
      />
      <FormModal
        open={modal === 'schedule'}
        onClose={close}
        title="Повторяющееся расписание"
        description="Занятия будут созданы на каждый выбранный день. Конфликты зала и тренера пропускаются."
        fields={[
          {
            name: 'weekdays',
            label: 'Дни недели',
            type: 'multiselect',
            options: WEEKDAYS.map((d, i) => ({ value: i, label: d })),
            default: [0, 2, 4],
          },
          { name: 'start_time', label: 'Начало', type: 'time', required: true, default: '18:00' },
          { name: 'end_time', label: 'Конец', type: 'time', required: true, default: '19:30' },
          { name: 'date_from', label: 'С даты', type: 'date', required: true, default: isoDate() },
          { name: 'date_to', label: 'По дату', type: 'date', required: true, default: isoDate(new Date(Date.now() + 28 * 86400000)) },
          { name: 'hall_id', label: 'Зал', type: 'select', numeric: true, options: refs.hallOptions, default: g.hall_id },
          { name: 'coach_id', label: 'Тренер', type: 'select', numeric: true, options: refs.coachOptions, default: g.coach_id },
        ]}
        onSubmit={(v) => bulk.mutate({ ...v, group_id: g.id })}
        loading={bulk.isPending}
        submitText="Создать занятия"
      />
      <ConfirmDialog open={modal === 'delete'} onClose={close} title="Удалить группу?" message="Все занятия группы также будут удалены." loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </div>
  )
}
