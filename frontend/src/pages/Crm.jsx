import clsx from 'clsx'
import { CalendarClock, Phone, Plus, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Button, FormModal, PageHeader } from '@/components/ui'
import { LEAD_STATUS, toOptions } from '@/lib/constants'
import { fmtDateTime, fromNow } from '@/lib/format'

const COLUMN_STYLE = {
  new: 'bg-brand-500',
  contacted: 'bg-sky-500',
  trial: 'bg-amber-500',
  converted: 'bg-emerald-500',
  lost: 'bg-slate-400',
}

const leadFields = (refs) => [
  { name: 'full_name', label: 'Имя', required: true, span: 2 },
  { name: 'phone', label: 'Телефон' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'source', label: 'Источник', placeholder: 'Instagram, сайт, рекомендация' },
  { name: 'direction_id', label: 'Интересует', type: 'select', numeric: true, options: refs.directionOptions },
  { name: 'status', label: 'Этап', type: 'select', required: true, default: 'new', options: toOptions(LEAD_STATUS) },
  { name: 'trial_at', label: 'Пробная тренировка', type: 'datetime' },
  { name: 'note', label: 'Заметка', type: 'textarea' },
]

export default function Crm() {
  const refs = useRefs()
  const navigate = useNavigate()
  const { data: leads = [] } = useApi('leads', '/leads')
  const { data: funnel } = useApi('leads', '/crm/funnel')
  const { create, update } = useCrud('leads', '/leads')
  const [editing, setEditing] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [overCol, setOverCol] = useState(null)
  const move = useApiMutation(({ id, status }) => api.patch(`/crm/leads/${id}/status`, null, { params: { new_status: status } }), {
    invalidate: ['leads'],
  })
  const convert = useApiMutation((id) => api.post(`/crm/leads/${id}/convert`), {
    invalidate: ['leads', 'athletes'],
    success: 'Лид стал клиентом!',
    onSuccess: (a) => navigate(`/athletes/${a.id}`),
  })
  const close = () => setEditing(null)

  const submit = (v) => {
    const body = { ...v, trial_at: v.trial_at ? `${v.trial_at}:00`.slice(0, 19) : null }
    if (editing === 'new') create.mutate(body, { onSuccess: close })
    else update.mutate({ id: editing.id, ...body }, { onSuccess: close })
  }

  return (
    <div>
      <PageHeader
        title="CRM · Лиды"
        description={funnel ? `Конверсия в клиентов: ${funnel.conversion_rate}% · перетаскивайте карточки между этапами` : ''}
        actions={
          <Button icon={Plus} onClick={() => setEditing('new')}>
            Новый лид
          </Button>
        }
      />
      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        {Object.entries(LEAD_STATUS).map(([status, meta]) => {
          const items = leads.filter((l) => l.status === status)
          return (
            <div
              key={status}
              onDragOver={(e) => {
                e.preventDefault()
                setOverCol(status)
              }}
              onDragLeave={() => setOverCol(null)}
              onDrop={() => {
                const lead = leads.find((l) => l.id === dragId)
                if (lead && lead.status !== status) move.mutate({ id: lead.id, status })
                setDragId(null)
                setOverCol(null)
              }}
              className={clsx(
                'flex w-[290px] shrink-0 flex-col rounded-2xl bg-slate-100/70 p-2 transition',
                overCol === status && 'bg-brand-50 ring-2 ring-brand-200',
              )}
            >
              <div className="flex items-center gap-2 px-2 py-2">
                <span className={clsx('size-2.5 rounded-full', COLUMN_STYLE[status])} />
                <p className="text-sm font-semibold text-slate-800">{meta.label}</p>
                <span className="ml-auto rounded-full bg-white px-2 text-xs font-semibold text-slate-500">{items.length}</span>
              </div>
              <div className="flex min-h-24 flex-col gap-2">
                {items.map((l) => (
                  <div
                    key={l.id}
                    draggable
                    onDragStart={() => setDragId(l.id)}
                    onClick={() => setEditing(l)}
                    className={clsx(
                      'cursor-grab rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-card transition hover:shadow-pop active:cursor-grabbing',
                      dragId === l.id && 'opacity-50',
                    )}
                  >
                    <p className="font-medium text-slate-900">{l.full_name}</p>
                    {refs.directionById[l.direction_id] && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="size-1.5 rounded-full" style={{ background: refs.directionById[l.direction_id].color }} />
                        {refs.directionById[l.direction_id].name}
                      </p>
                    )}
                    {l.phone && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                        <Phone className="size-3" /> {l.phone}
                      </p>
                    )}
                    {l.trial_at && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <CalendarClock className="size-3" /> {fmtDateTime(l.trial_at)}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">
                        {l.source ? `${l.source} · ` : ''}
                        {fromNow(l.created_at)}
                      </span>
                      {!l.athlete_id && status !== 'lost' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            convert.mutate(l.id)
                          }}
                          title="Сделать клиентом"
                          className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                        >
                          <UserCheck className="size-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      <FormModal
        open={!!editing}
        onClose={close}
        title={editing === 'new' ? 'Новый лид' : editing?.full_name}
        fields={leadFields(refs)}
        initialValues={editing !== 'new' ? editing : undefined}
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />
    </div>
  )
}
