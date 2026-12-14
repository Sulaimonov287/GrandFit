import { Plus, Shield, Users, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, Card, EmptyState, FormModal, PageHeader, Progress, SearchInput, Select, Spinner } from '@/components/ui'
import { GROUP_LEVELS } from '@/lib/constants'
import { ageRange } from '@/lib/format'
import { groupFields } from './groupFields'
import { HoverLift, Stagger } from '@/components/motion'

export default function Groups() {
  const navigate = useNavigate()
  const refs = useRefs()
  const { isStaff } = useAuth()
  const [q, setQ] = useState('')
  const [direction, setDirection] = useState('')
  const [creating, setCreating] = useState(false)
  const { data = [], isLoading } = useApi('groups', '/groups', { q: q || undefined, direction_id: direction || undefined })
  const { create } = useCrud('groups', '/groups')

  return (
    <div>
      <PageHeader
        title="Группы и команды"
        description="Группы по уровню и возрасту, команды с составом"
        actions={
          isStaff && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              Новая группа
            </Button>
          )
        }
      />
      <HelpBanner id="groups" title="Группы — основа расписания" steps={['Создайте группу: направление, тренер, зал и лимит мест', 'Откройте группу → «Добавить участника»', 'Нажмите «Расписание», выберите дни недели — занятия создадутся на месяц вперёд']} />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <SearchInput value={q} onChange={setQ} placeholder="Поиск группы" className="sm:w-80" />
        <div className="sm:w-56">
          <Select value={direction} onChange={(e) => setDirection(e.target.value)} placeholder="Все направления" options={refs.directionOptions} />
        </div>
      </div>

      {isLoading && <Spinner />}
      {!isLoading && data.length === 0 && (
        <Card>
          <EmptyState icon={UsersRound} title="Групп пока нет" />
        </Card>
      )}

      <Stagger key={data.length} className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {data.map((g) => {
          const dir = refs.directionById[g.direction_id]
          const fill = g.members_count / g.capacity
          return (
            <HoverLift
              as="button"
              key={g.id}
              onClick={() => navigate(`/groups/${g.id}`)}
              className="card group relative cursor-pointer overflow-hidden p-5 text-left transition-shadow hover:shadow-pop"
            >
              <span className="absolute inset-y-0 left-0 w-1" style={{ background: dir?.color }} />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: dir?.color }}>
                    {dir?.name}
                  </p>
                  <p className="mt-1 text-[17px] font-semibold text-slate-900">{g.name}</p>
                </div>
                <div className="flex gap-1.5">
                  {g.is_team && (
                    <Badge tone="violet">
                      <Shield className="size-3" /> Команда
                    </Badge>
                  )}
                  <Badge tone="brand">{GROUP_LEVELS[g.level]}</Badge>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 text-sm text-slate-600">
                <p>Тренер: <span className="font-medium text-slate-800">{refs.coachById[g.coach_id]?.full_name || '—'}</span></p>
                <p>
                  Возраст:{' '}
                  <span className="font-medium text-slate-800">
                    {ageRange(g.age_min, g.age_max) || 'любой'}
                  </span>
                </p>
                <p>Зал: <span className="font-medium text-slate-800">{refs.hallById[g.hall_id]?.name || '—'}</span></p>
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 text-slate-500">
                    <Users className="size-3.5" /> Участники
                  </span>
                  <span className="font-semibold text-slate-800">
                    {g.members_count} / {g.capacity}
                  </span>
                </div>
                <Progress value={g.members_count} max={g.capacity} tone={fill >= 1 ? 'red' : fill > 0.8 ? 'amber' : 'green'} />
              </div>
            </HoverLift>
          )
        })}
      </Stagger>

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        title="Новая группа"
        size="lg"
        fields={groupFields(refs)}
        onSubmit={(v) => create.mutate(v, { onSuccess: (g) => navigate(`/groups/${g.id}`) })}
        loading={create.isPending}
      />
    </div>
  )
}
