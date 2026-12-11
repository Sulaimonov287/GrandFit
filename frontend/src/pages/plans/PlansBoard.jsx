import { Dumbbell, Flame, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Stagger, StaggerItem } from '@/components/motion'
import { Avatar, Button, Card, ConfirmDialog, EmptyState, Segmented, Spinner } from '@/components/ui'
import { AssignGroupModal, NutritionPlanView, PlanEditor, PlanHeader, TrainingPlanView } from './planUi'

/**
 * Training programs + nutrition plans list.
 *   athleteId — scope to one athlete (athlete card, personal cabinet)
 *   showAthlete — show athlete name on each plan (coach overview)
 */
export function PlansBoard({ athleteId, showAthlete = false }) {
  const { user, isStaff, isHome } = useAuth()
  const navigate = useNavigate()
  const [kind, setKind] = useState('training')
  const [editing, setEditing] = useState(null) // null | 'new' | plan
  const [deleting, setDeleting] = useState(null)
  const [assigning, setAssigning] = useState(null)

  const { data: plans = [], isLoading } = useApi('plans', `/plans/${kind}`, { athlete_id: athleteId })
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: isStaff && !athleteId })
  const athleteName = Object.fromEntries(athletes.map((a) => [a.id, a.full_name]))
  const remove = useApiMutation((p) => api.delete(`/plans/${kind}/${p.id}`), {
    invalidate: ['plans', 'my-day'],
    success: 'План удалён',
    onSuccess: () => setDeleting(null),
  })

  const canEdit = (p) => isStaff || p.author?.id === user.id

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'training', label: '🏋️ Тренировки' },
            { value: 'nutrition', label: '🥗 Питание' },
          ]}
        />
        <Button icon={Plus} onClick={() => setEditing('new')}>
          {kind === 'training' ? 'Новая программа' : 'Новый рацион'}
        </Button>
      </div>

      {isLoading && <Spinner />}
      {!isLoading && plans.length === 0 && (
        <Card>
          <EmptyState
            icon={kind === 'training' ? Dumbbell : Flame}
            title={kind === 'training' ? 'Программ тренировок пока нет' : 'Планов питания пока нет'}
            description={isStaff ? 'Составьте индивидуальный план — спортсмен получит уведомление' : isHome ? 'Планов пока нет — составьте свой или попросите AI-тренера' : 'Тренер ещё не назначил план — вы можете составить свой'}
            action={<Button icon={Plus} onClick={() => setEditing('new')}>Создать</Button>}
          />
        </Card>
      )}

      <Stagger key={kind} className="space-y-5">
        {plans.map((p) => (
          <StaggerItem key={p.id}>
            <Card className="p-5 transition-shadow hover:shadow-pop">
              {showAthlete && (
                <button onClick={() => navigate(`/athletes/${p.athlete_id}`)} className="mb-3 flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand-700">
                  <Avatar name={athleteName[p.athlete_id] || '?'} size="xs" /> {athleteName[p.athlete_id] || `Спортсмен #${p.athlete_id}`}
                </button>
              )}
              <PlanHeader
                plan={p}
                kind={kind}
                canEdit={canEdit(p)}
                onEdit={() => setEditing(p)}
                onDelete={() => setDeleting(p)}
                onAssign={isStaff ? () => setAssigning(p) : undefined}
              />
              {kind === 'training' ? <TrainingPlanView plan={p} /> : <NutritionPlanView plan={p} />}
            </Card>
          </StaggerItem>
        ))}
      </Stagger>

      <PlanEditor open={!!editing} onClose={() => setEditing(null)} kind={kind} plan={editing !== 'new' ? editing : null} athleteId={athleteId} athletes={athletes} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} title="Удалить план?" message={deleting?.title} loading={remove.isPending} onConfirm={() => remove.mutate(deleting)} />
      {assigning && <AssignGroupModal open onClose={() => setAssigning(null)} kind={kind} plan={assigning} />}
    </div>
  )
}
