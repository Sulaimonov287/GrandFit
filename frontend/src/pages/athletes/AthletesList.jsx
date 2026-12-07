import { Archive, Plus, Users } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '@/api/client'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, DataTable, EmptyState, FormModal, PageHeader, SearchInput, Segmented, Select } from '@/components/ui'
import { age, fmtDate, money } from '@/lib/format'
import { athleteFields, toAthletePayload } from './athleteFields'

export default function AthletesList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const refs = useRefs()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [groupId, setGroupId] = useState('')
  const [debt, setDebt] = useState('')
  const search = useDeferredValue(q)

  const { data = [], isLoading } = useApi('athletes', '/athletes', {
    q: search || undefined,
    status,
    group_id: groupId || undefined,
    has_debt: debt || undefined,
  })

  const creating = params.get('new') === '1'
  const closeCreate = () => setParams({})
  const create = useApiMutation((body) => api.post('/athletes', body), {
    invalidate: ['athletes', 'groups', 'dashboard'],
    success: 'Спортсмен добавлен',
    onSuccess: (a) => navigate(`/athletes/${a.id}`),
  })

  const columns = [
    {
      key: 'full_name',
      header: 'Спортсмен',
      sortable: true,
      render: (a) => (
        <div className="flex items-center gap-3">
          <Avatar name={a.full_name} src={a.photo_url} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900">{a.full_name}</p>
            <p className="truncate text-xs text-slate-500">{a.phone || '—'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'age',
      header: 'Возраст',
      sortable: true,
      sortValue: (a) => age(a.birth_date),
      render: (a) => (a.birth_date ? <span className="tabular-nums">{age(a.birth_date)} лет</span> : '—'),
    },
    {
      key: 'groups',
      header: 'Группы',
      render: (a) =>
        a.groups.length ? (
          <div className="flex flex-wrap gap-1">
            {a.groups.map((g) => (
              <Badge key={g}>{g}</Badge>
            ))}
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'active_subscription',
      header: 'Абонемент',
      render: (a) =>
        a.active_subscription ? (
          <div>
            <p className="text-[13px] font-medium text-slate-800">{a.active_subscription}</p>
            <p className="text-xs text-slate-500">
              до {fmtDate(a.subscription_end, 'd MMM')}
              {a.visits_left != null && ` · ${a.visits_left} зан.`}
            </p>
          </div>
        ) : (
          <Badge tone="red">Нет абонемента</Badge>
        ),
    },
    {
      key: 'medical',
      header: 'Мед. справка',
      render: (a) => {
        if (!a.medical_cert_until) return <span className="text-slate-400">—</span>
        const expired = new Date(a.medical_cert_until) < new Date()
        return <Badge tone={expired ? 'red' : 'green'}>{expired ? 'Просрочена' : `до ${fmtDate(a.medical_cert_until, 'dd.MM.yy')}`}</Badge>
      },
    },
    {
      key: 'debt',
      header: 'Долг',
      align: 'right',
      sortable: true,
      render: (a) =>
        a.debt > 0 ? <span className="font-semibold text-rose-600 tabular-nums">{money(a.debt)}</span> : <span className="text-slate-400">—</span>,
    },
  ]

  return (
    <div>
      <PageHeader
        title="Спортсмены"
        description={`${data.length} в списке`}
        actions={
          <Button icon={Plus} onClick={() => setParams({ new: '1' })}>
            Добавить спортсмена
          </Button>
        }
      />
      <HelpBanner id="athletes" title="Здесь все спортсмены клуба" steps={['Нажмите «Добавить спортсмена» — заполните имя и телефон', 'Откройте карточку спортсмена → «Продать абонемент»', 'Красная метка «Нет абонемента» — пора предложить продление']} />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Поиск по имени или телефону" className="lg:w-80" />
          <div className="w-full lg:w-52">
            <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Все группы" options={refs.groupOptions} />
          </div>
          <div className="w-full lg:w-44">
            <Select
              value={debt}
              onChange={(e) => setDebt(e.target.value)}
              placeholder="Все"
              options={[
                { value: 'true', label: 'Есть долг' },
                { value: 'false', label: 'Без долга' },
              ]}
            />
          </div>
          <div className="lg:ml-auto">
            <Segmented
              value={status}
              onChange={setStatus}
              options={[
                { value: 'active', label: 'Активные' },
                { value: 'archived', label: 'Архив' },
              ]}
            />
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={data}
          loading={isLoading}
          onRowClick={(a) => navigate(`/athletes/${a.id}`)}
          empty={
            <EmptyState
              icon={status === 'archived' ? Archive : Users}
              title={status === 'archived' ? 'Архив пуст' : 'Спортсменов не найдено'}
              description="Измените фильтры или добавьте первого спортсмена"
            />
          }
        />
      </Card>

      <FormModal
        open={creating}
        onClose={closeCreate}
        title="Новый спортсмен"
        description="Карточка спортсмена. Абонемент можно оформить сразу после создания."
        size="lg"
        fields={athleteFields(refs, { create: true })}
        onSubmit={(v) => create.mutate(toAthletePayload(v))}
        loading={create.isPending}
        submitText="Создать"
      />
    </div>
  )
}
