import { Check, Clock, Inbox, Mail, Phone, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { EASE_OUT } from '@/components/motion'
import { Avatar, Badge, Button, Card, EmptyState, FormModal } from '@/components/ui'
import { fromNow } from '@/lib/format'

const STATUS = { pending: ['amber', 'Ожидает'], approved: ['green', 'Одобрена'], rejected: ['red', 'Отклонена'] }

/** Admin inbox of coach applications (shown on the Coaches page). */
export function CoachApplications() {
  const refs = useRefs()
  const [showAll, setShowAll] = useState(false)
  const [approving, setApproving] = useState(null)
  const [rejecting, setRejecting] = useState(null)
  const { data: apps = [] } = useApi('coach-applications', '/coach-applications')
  const inv = ['coach-applications', 'coaches', 'groups', 'notifications']
  const approve = useApiMutation(({ id, ...b }) => api.post(`/coach-applications/${id}/approve`, b), {
    invalidate: inv,
    success: 'Тренер принят в команду, личная группа создана',
    onSuccess: () => setApproving(null),
  })
  const reject = useApiMutation(({ id, ...b }) => api.post(`/coach-applications/${id}/reject`, b), {
    invalidate: inv,
    success: 'Заявка отклонена',
    onSuccess: () => setRejecting(null),
  })

  const pending = apps.filter((a) => a.status === 'pending')
  const list = showAll ? apps : pending
  if (apps.length === 0) return null

  return (
    <Card className="mb-6 overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="relative flex size-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Inbox className="size-4.5" />
            {pending.length > 0 && <span className="absolute -top-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">{pending.length}</span>}
          </span>
          <div>
            <p className="font-display font-bold text-slate-900">Заявки тренеров</p>
            <p className="text-xs text-slate-500">{pending.length ? `${pending.length} ждут вашего решения` : 'Новых заявок нет'}</p>
          </div>
        </div>
        <button onClick={() => setShowAll((v) => !v)} className="cursor-pointer text-xs font-semibold text-brand-600 hover:text-brand-700">
          {showAll ? 'Только новые' : 'Вся история'}
        </button>
      </div>
      {list.length === 0 && <EmptyState icon={Check} title="Все заявки рассмотрены" className="py-8" />}
      <div className="divide-y divide-slate-100">
        <AnimatePresence initial={false}>
          {list.map((a) => {
            const dir = refs.directionById[a.direction_id]
            return (
              <motion.div
                key={a.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 30, transition: { duration: 0.2 } }}
                transition={{ duration: 0.35, ease: EASE_OUT }}
                className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <Avatar name={a.user.full_name} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{a.user.full_name}</p>
                      <Badge tone={STATUS[a.status][0]} dot>{STATUS[a.status][1]}</Badge>
                      {dir && (
                        <Badge>
                          <span className="size-1.5 rounded-full" style={{ background: dir.color }} /> {dir.name}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {a.specialization || 'Специализация не указана'} · стаж {a.experience_years} л.
                    </p>
                    {a.message && <p className="mt-1.5 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 italic">«{a.message}»</p>}
                    {a.reject_reason && <p className="mt-1 text-xs text-rose-600">Причина: {a.reject_reason}</p>}
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Mail className="size-3.5" /> {a.user.email}</span>
                      {a.user.phone && <span className="flex items-center gap-1"><Phone className="size-3.5" /> {a.user.phone}</span>}
                      <span className="flex items-center gap-1"><Clock className="size-3.5" /> {fromNow(a.created_at)}</span>
                    </div>
                  </div>
                </div>
                {a.status === 'pending' && (
                  <div className="flex shrink-0 gap-2">
                    <Button variant="danger-ghost" icon={X} onClick={() => setRejecting(a)}>Отклонить</Button>
                    <Button variant="success" icon={Check} onClick={() => setApproving(a)}>Принять</Button>
                  </div>
                )}
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>

      <FormModal
        open={!!approving}
        onClose={() => setApproving(null)}
        title="Принять тренера"
        description={`${approving?.user.full_name} получит доступ, а для него будет создана личная группа`}
        fields={[
          { name: 'group_name', label: 'Название личной группы', span: 2, default: approving ? `Группа · ${approving.user.full_name}` : '' },
          { name: 'direction_id', label: 'Направление группы', type: 'select', numeric: true, required: true, options: refs.directionOptions, default: approving?.direction_id ?? refs.directions[0]?.id },
          { name: 'capacity', label: 'Лимит участников', type: 'number', min: 1, default: 20, required: true },
        ]}
        onSubmit={(v) => approve.mutate({ id: approving.id, ...v })}
        loading={approve.isPending}
        submitText="Принять в команду"
        size="sm"
      />
      <FormModal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Отклонить заявку"
        description="Причину увидит тренер при попытке входа"
        fields={[{ name: 'reason', label: 'Причина (необязательно)', type: 'textarea' }]}
        onSubmit={(v) => reject.mutate({ id: rejecting.id, ...v })}
        loading={reject.isPending}
        submitText="Отклонить"
        size="sm"
      />
    </Card>
  )
}
