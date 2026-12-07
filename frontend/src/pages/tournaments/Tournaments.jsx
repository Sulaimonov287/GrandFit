import { CalendarDays, MapPin, Plus, Trophy, Users } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApi, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Card, EmptyState, FormModal, PageHeader, Spinner, StatusBadge, Button } from '@/components/ui'
import { TOURNAMENT_FORMATS, TOURNAMENT_STATUS, toOptions } from '@/lib/constants'
import { fmtDate, isoDate } from '@/lib/format'
import { HoverLift, Stagger } from '@/components/motion'

export default function Tournaments() {
  const navigate = useNavigate()
  const refs = useRefs()
  const { isStaff } = useAuth()
  const [creating, setCreating] = useState(false)
  const { data = [], isLoading } = useApi('tournaments', '/tournaments')
  const { create } = useCrud('tournaments', '/tournaments')

  return (
    <div>
      <PageHeader
        title="Турниры и соревнования"
        description="Плей-офф сетки и круговые лиги"
        actions={
          isStaff && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              Новый турнир
            </Button>
          )
        }
      />
      {isLoading && <Spinner />}
      {!isLoading && data.length === 0 && (
        <Card>
          <EmptyState icon={Trophy} title="Турниров пока нет" />
        </Card>
      )}
      <Stagger key={data.length} className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {data.map((t) => {
          const dir = refs.directionById[t.direction_id]
          return (
            <HoverLift
              as="button"
              key={t.id}
              onClick={() => navigate(`/tournaments/${t.id}`)}
              className="card group cursor-pointer overflow-hidden text-left transition-shadow hover:shadow-pop"
            >
              <div className="relative h-24 overflow-hidden bg-ink-950">
                <div className="absolute -top-10 -right-6 size-40 rounded-full blur-2xl" style={{ background: `${dir?.color || '#6366f1'}66` }} />
                <Trophy className="absolute right-5 bottom-4 size-12 text-white/10" />
                <div className="absolute bottom-3 left-5 flex gap-2">
                  <StatusBadge map={TOURNAMENT_STATUS} value={t.status} />
                  <Badge tone="violet">{TOURNAMENT_FORMATS[t.format]}</Badge>
                </div>
              </div>
              <div className="p-5">
                <p className="text-[17px] font-semibold text-slate-900 group-hover:text-brand-700">{t.name}</p>
                <div className="mt-3 space-y-1.5 text-sm text-slate-500">
                  {dir && (
                    <p className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: dir.color }} /> {dir.name}
                    </p>
                  )}
                  <p className="flex items-center gap-2">
                    <Users className="size-4" /> {t.participants_count} участников
                  </p>
                  {t.start_date && (
                    <p className="flex items-center gap-2">
                      <CalendarDays className="size-4" /> {fmtDate(t.start_date)}
                    </p>
                  )}
                  {t.location && (
                    <p className="flex items-center gap-2">
                      <MapPin className="size-4" /> {t.location}
                    </p>
                  )}
                </div>
              </div>
            </HoverLift>
          )
        })}
      </Stagger>

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        title="Новый турнир"
        fields={[
          { name: 'name', label: 'Название', required: true, span: 2 },
          { name: 'format', label: 'Формат', type: 'select', required: true, default: 'single_elimination', options: toOptions(TOURNAMENT_FORMATS) },
          { name: 'direction_id', label: 'Направление', type: 'select', numeric: true, options: refs.directionOptions },
          { name: 'start_date', label: 'Дата начала', type: 'date', default: isoDate() },
          { name: 'location', label: 'Место' },
          { name: 'points_win', label: 'Очков за победу', type: 'number', default: 3, hidden: (v) => v.format !== 'round_robin' },
          { name: 'points_draw', label: 'Очков за ничью', type: 'number', default: 1, hidden: (v) => v.format !== 'round_robin' },
          { name: 'description', label: 'Описание', type: 'textarea' },
        ]}
        onSubmit={(v) => create.mutate(v, { onSuccess: (t) => navigate(`/tournaments/${t.id}`) })}
        loading={create.isPending}
      />
    </div>
  )
}
