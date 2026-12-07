import clsx from 'clsx'
import { ArrowLeft, Baby, Check, Flame, KeyRound, MessageCircle, UserPlus, Users, UsersRound } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { HelpBanner } from '@/components/HelpBanner'
import { EASE_OUT, Stagger, StaggerItem } from '@/components/motion'
import { Avatar, Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, PageHeader, Progress, Segmented, Select, Spinner } from '@/components/ui'

const ROLE_CARDS = [
  { value: 'athlete', icon: Flame, title: 'Спортсмен', text: 'Тренируется в вашей группе. Получит кабинет, QR-пропуск, «Мой день» и чат с вами.', tone: 'bg-orange-50 text-orange-600' },
  { value: 'parent', icon: Baby, title: 'Родитель', text: 'Следит за ребёнком из вашей группы: посещения, оплаты, расписание и связь с вами.', tone: 'bg-violet-50 text-violet-600' },
]

function RegisterModal({ open, onClose, groups, athletes }) {
  const [role, setRole] = useState(null)
  const [form, setForm] = useState({})
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const reset = () => {
    setRole(null)
    setForm({})
  }
  const close = () => {
    reset()
    onClose()
  }
  const save = useApiMutation((b) => api.post('/coach/team', b), {
    invalidate: ['coach-team', 'athletes', 'groups'],
    success: (p) => `${p.role === 'athlete' ? 'Спортсмен' : 'Родитель'} ${p.full_name} зарегистрирован — передайте email и пароль`,
    onSuccess: close,
  })

  const submit = (e) => {
    e.preventDefault()
    save.mutate({
      role,
      full_name: form.full_name,
      email: form.email,
      password: form.password,
      phone: form.phone || null,
      ...(role === 'athlete'
        ? { group_id: Number(form.group_id || groups[0]?.id), birth_date: form.birth_date || null, gender: form.gender || null }
        : { child_ids: (form.child_ids || []).map(Number) }),
    })
  }
  const toggleChild = (id) =>
    setForm((f) => {
      const cur = new Set(f.child_ids || [])
      if (cur.has(id)) cur.delete(id)
      else cur.add(id)
      return { ...f, child_ids: [...cur] }
    })

  return (
    <Modal
      open={open}
      onClose={close}
      size="md"
      title={role ? `Новый ${role === 'athlete' ? 'спортсмен' : 'родитель'}` : 'Кого регистрируем?'}
      description={role ? 'Аккаунт создаётся сразу — передайте человеку email и пароль' : 'Выберите роль — её нельзя будет сменить самостоятельно'}
    >
      <AnimatePresence mode="wait" initial={false}>
        {!role ? (
          <motion.div key="pick" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.25, ease: EASE_OUT }} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ROLE_CARDS.map((r) => (
              <motion.button
                key={r.value}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                disabled={r.value === 'parent' && athletes.length === 0}
                onClick={() => setRole(r.value)}
                className="cursor-pointer rounded-2xl border border-slate-200 p-5 text-left transition hover:border-slate-900 hover:shadow-pop disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className={clsx('flex size-11 items-center justify-center rounded-xl', r.tone)}>
                  <r.icon className="size-5.5" />
                </span>
                <p className="font-display mt-4 text-lg font-bold text-slate-900">{r.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">{r.text}</p>
                {r.value === 'parent' && athletes.length === 0 && <p className="mt-2 text-xs text-amber-600">Сначала зарегистрируйте спортсмена</p>}
              </motion.button>
            ))}
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.25, ease: EASE_OUT }} className="space-y-4">
            <button type="button" onClick={reset} className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
              <ArrowLeft className="size-4" /> Другая роль
            </button>
            <Field label="ФИО" required>
              <Input required minLength={2} value={form.full_name || ''} onChange={set('full_name')} placeholder="Фамилия Имя" />
            </Field>
            {role === 'athlete' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="Группа" required className="sm:col-span-3">
                  <Select required value={form.group_id || groups[0]?.id || ''} onChange={set('group_id')} options={groups.map((g) => ({ value: g.id, label: `${g.name} · ${g.members_count}/${g.capacity}` }))} />
                </Field>
                <Field label="Дата рождения" className="sm:col-span-2">
                  <Input type="date" value={form.birth_date || ''} onChange={set('birth_date')} />
                </Field>
                <Field label="Пол">
                  <Select value={form.gender || ''} onChange={set('gender')} placeholder="—" options={[{ value: 'male', label: 'Муж.' }, { value: 'female', label: 'Жен.' }]} />
                </Field>
              </div>
            ) : (
              <Field label="Чей родитель" required hint="Можно выбрать нескольких детей">
                <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                  {athletes.map((a) => {
                    const on = (form.child_ids || []).includes(a.athlete_id)
                    return (
                      <button
                        type="button"
                        key={a.athlete_id}
                        onClick={() => toggleChild(a.athlete_id)}
                        className={clsx('flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-sm transition', on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700 hover:border-slate-300')}
                      >
                        {on && <Check className="size-3.5" />}
                        {a.full_name}
                      </button>
                    )
                  })}
                </div>
              </Field>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Email для входа" required>
                <Input type="email" required value={form.email || ''} onChange={set('email')} />
              </Field>
              <Field label="Телефон">
                <Input value={form.phone || ''} onChange={set('phone')} placeholder="+992 …" />
              </Field>
            </div>
            <Field label="Пароль" required hint="Минимум 6 символов — человек сможет сменить его позже">
              <Input type="password" required minLength={6} value={form.password || ''} onChange={set('password')} />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={close}>Отмена</Button>
              <Button type="submit" icon={UserPlus} loading={save.isPending} disabled={role === 'parent' && !(form.child_ids || []).length}>
                Зарегистрировать
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </Modal>
  )
}

export default function MyTeam() {
  const navigate = useNavigate()
  const refs = useRefs()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const { data, isLoading } = useApi('coach-team', '/coach/team')
  const athletes = useMemo(() => (data?.people || []).filter((p) => p.role === 'athlete'), [data])

  if (isLoading) return <Spinner />
  if (!data) return <EmptyState title="Раздел доступен тренерам" />
  const people = data.people.filter((p) => filter === 'all' || p.role === filter)

  return (
    <div>
      <PageHeader
        title="Моя команда"
        description="Ваши группы и люди, которых вы ведёте"
        actions={
          <Button icon={UserPlus} onClick={() => setOpen(true)} disabled={!data.groups.length}>
            Зарегистрировать
          </Button>
        }
      />
      <HelpBanner
        id="my-team"
        title="Как собрать свою команду"
        steps={['Нажмите «Зарегистрировать» и выберите роль: спортсмен или родитель', 'Спортсмен сразу попадает в вашу группу и получает доступ в кабинет', 'Родителя привязывают к ребёнку — он увидит посещения и сможет писать вам']}
      />

      <Stagger className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.groups.map((g) => {
          const dir = refs.directionById[g.direction_id]
          return (
            <StaggerItem key={g.id}>
              <motion.button whileHover={{ y: -3 }} onClick={() => navigate(`/groups/${g.id}`)} className="card relative w-full cursor-pointer overflow-hidden p-5 text-left transition-shadow hover:shadow-pop">
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: dir?.color }} />
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: dir?.color }}>{dir?.name}</p>
                  <UsersRound className="size-4 text-slate-400" />
                </div>
                <p className="font-display mt-1 text-lg font-bold text-slate-900">{g.name}</p>
                <div className="mt-3 flex justify-between text-xs">
                  <span className="text-slate-500">Участники</span>
                  <span className="font-semibold text-slate-800">{g.members_count} / {g.capacity}</span>
                </div>
                <Progress value={g.members_count} max={g.capacity} className="mt-1.5" tone={g.members_count >= g.capacity ? 'red' : 'green'} />
              </motion.button>
            </StaggerItem>
          )
        })}
      </Stagger>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <p className="font-display font-bold text-slate-900">Люди · {data.people.length}</p>
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'Все' },
              { value: 'athlete', label: 'Спортсмены' },
              { value: 'parent', label: 'Родители' },
            ]}
          />
        </div>
        <DataTable
          rows={people}
          rowKey="full_name"
          empty={<EmptyState icon={Users} title="Пока никого" description="Зарегистрируйте первого спортсмена своей группы" action={<Button icon={UserPlus} onClick={() => setOpen(true)}>Зарегистрировать</Button>} />}
          columns={[
            {
              key: 'name',
              header: 'Человек',
              render: (p) => (
                <div className="flex items-center gap-3">
                  <Avatar name={p.full_name} size="sm" />
                  <div>
                    <p className="font-medium text-slate-900">{p.full_name}</p>
                    <p className="text-xs text-slate-500">{p.email || p.phone || '—'}</p>
                  </div>
                </div>
              ),
            },
            { key: 'role', header: 'Роль', render: (p) => (p.role === 'athlete' ? <Badge tone="amber">Спортсмен</Badge> : <Badge tone="violet">Родитель</Badge>) },
            { key: 'link', header: 'Группа / ребёнок', render: (p) => <span className="text-sm text-slate-600">{(p.role === 'athlete' ? p.groups : p.children).join(', ')}</span> },
            {
              key: 'account',
              header: 'Кабинет',
              render: (p) => (p.has_account ? <Badge tone="green" dot>Есть доступ</Badge> : <Badge><KeyRound className="size-3" /> Нет</Badge>),
            },
            {
              key: 'act',
              header: '',
              align: 'right',
              render: (p) => (
                <div className="flex justify-end gap-1">
                  {p.user_id && <Button size="icon-sm" variant="ghost" icon={MessageCircle} title="Написать" onClick={() => navigate(`/chat?user=${p.user_id}`)} />}
                  {p.athlete_id && <Button size="sm" variant="ghost" onClick={() => navigate(`/athletes/${p.athlete_id}`)}>Открыть</Button>}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <RegisterModal open={open} onClose={() => setOpen(false)} groups={data.groups} athletes={athletes} />
    </div>
  )
}
