import { Award, Briefcase, Dumbbell, Mail, Pencil, Phone, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useApi, useCrud } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, FormModal, PageHeader, SearchInput, Spinner } from '@/components/ui'
import { SALARY_SCHEMES, toOptions } from '@/lib/constants'
import { CoachApplications } from './team/CoachApplications'
import { money } from '@/lib/format'
import { HoverLift, Stagger } from '@/components/motion'

const coachFields = (refs, editing) => [
  { name: 'full_name', label: 'ФИО', required: true, span: 2 },
  { name: 'specialization', label: 'Специализация', placeholder: 'Бокс, КМС' },
  { name: 'experience_years', label: 'Стаж (лет)', type: 'number', min: 0, default: 0 },
  { name: 'phone', label: 'Телефон' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'direction_ids', label: 'Направления', type: 'multiselect', options: refs.directionOptions },
  { name: 'branch_ids', label: 'Филиалы', type: 'multiselect', options: refs.branchOptions },
  { name: 'salary_scheme', label: 'Схема оплаты', type: 'select', required: true, default: 'per_session', options: toOptions(SALARY_SCHEMES) },
  { name: 'salary_rate', label: 'Ставка', type: 'number', step: '0.01', min: 0, default: 0, hint: 'За период / за тренировку / за спортсмена' },
  { name: 'certificates', label: 'Сертификаты', type: 'tags', span: 2, hint: 'Через запятую' },
  { name: 'bio', label: 'О тренере', type: 'textarea' },
  ...(!editing
    ? [
        { name: 'with_account', label: 'Создать аккаунт тренера', type: 'checkbox', span: 2, hint: 'Доступ к расписанию, группам и отметке посещений' },
        { name: 'account_email', label: 'Email для входа', type: 'email', hidden: (v) => !v.with_account },
        { name: 'account_password', label: 'Пароль', type: 'password', hidden: (v) => !v.with_account },
      ]
    : []),
]

const toPayload = ({ with_account, account_email, account_password, ...v }) => ({
  ...v,
  ...(with_account && account_email ? { account: { email: account_email, password: account_password } } : {}),
})

export default function Coaches() {
  const refs = useRefs()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // null | 'new' | coach
  const [deleting, setDeleting] = useState(null)
  const { data = [], isLoading } = useApi('coaches', '/coaches', { q: q || undefined })
  const { create, update, remove } = useCrud('coaches', '/coaches', { invalidate: ['groups'] })

  const close = () => setEditing(null)
  const submit = (v) => {
    const body = toPayload(v)
    if (editing === 'new') create.mutate(body, { onSuccess: close })
    else update.mutate({ id: editing.id, ...body }, { onSuccess: close })
  }

  return (
    <div>
      <PageHeader
        title="Тренеры"
        description="Профили, специализации и схемы оплаты"
        actions={
          <Button icon={Plus} onClick={() => setEditing('new')}>
            Добавить тренера
          </Button>
        }
      />
      <CoachApplications />
      <SearchInput value={q} onChange={setQ} placeholder="Поиск тренера" className="mb-5 max-w-sm" />

      {isLoading && <Spinner />}
      {!isLoading && data.length === 0 && (
        <Card>
          <EmptyState icon={Dumbbell} title="Тренеров пока нет" />
        </Card>
      )}
      <Stagger key={data.length} className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {data.map((c) => (
          <HoverLift key={c.id} className="card group flex flex-col p-5 transition-shadow hover:shadow-pop">
            <div className="flex items-start gap-4">
              <Avatar name={c.full_name} src={c.photo_url} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-[15px] font-semibold text-slate-900">{c.full_name}</p>
                  {!c.is_active && <Badge>Неактивен</Badge>}
                  {c.user_id && <Badge tone="brand">Аккаунт</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-slate-500">{c.specialization || '—'}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.directions.map((d) => (
                    <span key={d.id} className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      <span className="size-1.5 rounded-full" style={{ background: d.color }} />
                      {d.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Briefcase className="size-4 text-slate-400" /> {c.experience_years} лет опыта
              </div>
              <div className="text-right font-semibold text-slate-800">
                {money(c.salary_rate)}
                <span className="block text-xs font-normal text-slate-500">{SALARY_SCHEMES[c.salary_scheme]}</span>
              </div>
            </div>
            <div className="mt-3 space-y-1 text-sm text-slate-600">
              {c.phone && (
                <p className="flex items-center gap-2">
                  <Phone className="size-3.5 text-slate-400" /> {c.phone}
                </p>
              )}
              {c.email && (
                <p className="flex items-center gap-2">
                  <Mail className="size-3.5 text-slate-400" /> {c.email}
                </p>
              )}
              {c.certificates.length > 0 && (
                <p className="flex items-center gap-2">
                  <Award className="size-3.5 text-amber-500" /> {c.certificates.join(', ')}
                </p>
              )}
            </div>
            <div className="mt-auto flex justify-end gap-1 pt-4">
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(c)}>
                Изменить
              </Button>
              <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={() => setDeleting(c)} />
            </div>
          </HoverLift>
        ))}
      </Stagger>

      <FormModal
        open={!!editing}
        onClose={close}
        size="lg"
        title={editing === 'new' ? 'Новый тренер' : 'Редактирование тренера'}
        fields={coachFields(refs, editing !== 'new')}
        initialValues={
          editing && editing !== 'new'
            ? { ...editing, direction_ids: editing.directions.map((d) => d.id), branch_ids: editing.branches.map((b) => b.id) }
            : undefined
        }
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Удалить тренера?"
        message={`${deleting?.full_name} будет удалён. Группы останутся без тренера.`}
        loading={remove.isPending}
        onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  )
}
