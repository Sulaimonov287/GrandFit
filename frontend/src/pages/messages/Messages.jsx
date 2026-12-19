import clsx from 'clsx'
import { ArrowRight, Bell, Check, CheckCheck, Eye, Inbox, Info, Mail, MailWarning, Send, Users, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { HelpBanner } from '@/components/HelpBanner'
import { LogoMark } from '@/components/layout/Logo'
import { EASE_OUT, Stagger, StaggerItem } from '@/components/motion'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, SearchInput, Segmented, Textarea } from '@/components/ui'
import { ROLES } from '@/lib/constants'
import { fromNow, pluralize } from '@/lib/format'

const ROLE_CHOICES_ADMIN = ['athlete', 'parent', 'coach', 'manager', 'club_admin']
const ROLE_CHOICES_COACH = ['athlete', 'parent', 'coach']

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium transition',
        active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700 hover:border-slate-300',
      )}
    >
      {active && <Check className="size-3.5" />}
      {children}
    </button>
  )
}

function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function EmailPreview({ subject, body, author, club }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#f3f4f6] p-4">
      <div className="mx-auto max-w-md overflow-hidden rounded-xl border border-[#e5e7eb] bg-white text-left shadow-sm">
        <div className="flex items-center gap-2 bg-[#111318] px-5 py-3.5">
          <LogoMark className="size-7" inverted />
          <span className="text-[15px] font-extrabold tracking-tight text-white">
            GrandFit<span className="text-[#E3B341]">.</span>
          </span>
        </div>
        <div className="px-5 pt-5 pb-2">
          <p className="text-lg leading-snug font-bold text-[#111318]">{subject || 'Тема письма'}</p>
          <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap text-[#334155]">{body || 'Текст сообщения…'}</p>
          <p className="mt-3 text-sm text-[#334155]">— {author}, {club}</p>
        </div>
        <div className="px-5 pt-2 pb-5">
          <span className="inline-block rounded-lg bg-[#111318] px-4 py-2 text-xs font-bold text-white">Открыть GrandFit</span>
        </div>
        <p className="border-t border-[#f1f5f9] px-5 py-3 text-[11px] text-[#94a3b8]">{club} · Письмо отправлено через платформу GrandFit</p>
      </div>
    </div>
  )
}

/** Says why people are missing from the recipients instead of a bare «0», with the fix one click away. */
function AudienceHint({ preview, type, isCoach }) {
  if (!preview) return null
  const missing = preview.without_account || 0
  let text = null
  let action = null
  if (isCoach && preview.coach_profile_missing) {
    text = 'Ваш аккаунт не привязан к карточке тренера, поэтому учеников у вас пока нет. Попросите администратора клуба привязать аккаунт в разделе «Тренеры».'
  } else if (isCoach && !preview.groups_total) {
    text = 'Ваши ученики — это спортсмены из групп, где вы тренер. Пока вы не ведёте ни одной группы: попросите администратора назначить вас тренером группы.'
  } else if (type === 'groups' && !preview.groups_total) {
    text = 'В клубе пока нет групп. Создайте группу и добавьте в неё спортсменов, тогда сообщения можно будет отправлять по группам.'
    action = { to: '/groups', label: 'Создать группу' }
  } else if (missing > 0) {
    text = `${missing} ${pluralize(missing, ['спортсмен', 'спортсмена', 'спортсменов'])} без личного кабинета не ${missing === 1 ? 'получит' : 'получат'} сообщение. Кабинет создаётся в карточке спортсмена (кнопка «Создать кабинет»).`
    action = isCoach ? null : { to: '/athletes', label: 'К спортсменам' }
  }
  if (!text) {
    return <p className="mt-1.5 px-1 text-xs text-slate-400">Сообщения получают люди с личным кабинетом. Создать кабинет можно в карточке спортсмена.</p>
  }
  return (
    <div className="mt-2 flex flex-wrap items-start gap-x-3 gap-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[13px] leading-snug text-amber-900">
      <Info className="mt-0.5 size-4 shrink-0 text-amber-600" />
      <p className="min-w-0 flex-1">{text}</p>
      {action && (
        <Link to={action.to} className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-800 hover:text-amber-950">
          {action.label} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </div>
  )
}

function Composer({ mailStatus }) {
  const { user, isAdmin, isCoach } = useAuth()
  const refs = useRefs()
  const [type, setType] = useState(isAdmin ? 'all' : 'roles')
  const [roles, setRoles] = useState(['athlete'])
  const [groupIds, setGroupIds] = useState([])
  const [userIds, setUserIds] = useState([])
  const [q, setQ] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [channels, setChannels] = useState(['in_app', 'email'])
  const [showPreview, setShowPreview] = useState(false)

  const { data: contacts = [] } = useApi('chat-contacts', '/chat/contacts', null, { enabled: type === 'users' })
  const groups = isCoach ? refs.groups.filter((g) => refs.coachById[g.coach_id]?.user_id === user.id) : refs.groups
  const audience = useMemo(() => ({ type, roles, group_ids: groupIds, user_ids: userIds }), [type, roles, groupIds, userIds])
  const debounced = useDebounced(audience)
  const [preview, setPreview] = useState(null)

  useEffect(() => {
    let alive = true
    api
      .post('/broadcasts/preview', debounced)
      .then((r) => alive && setPreview(r.data))
      .catch(() => alive && setPreview(null))
    return () => {
      alive = false
    }
  }, [debounced])

  const send = useApiMutation((b) => api.post('/broadcasts', b), {
    invalidate: ['broadcasts', 'mail-logs', 'notifications'],
    success: (r) => `Отправлено: ${r.recipients_count} ${pluralize(r.recipients_count, ['получатель', 'получателя', 'получателей'])}${r.emails_queued ? `, писем: ${r.emails_queued}` : ''}`,
    onSuccess: () => {
      setSubject('')
      setBody('')
    },
  })

  const toggle = (list, set, v) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const count = preview?.count ?? 0
  const canSend = subject.trim().length >= 2 && body.trim() && channels.length && count > 0

  return (
    <Card className="p-5 sm:p-6">
      <p className="font-display text-lg font-bold text-slate-900">Новое сообщение</p>

      <Field label="Кому" className="mt-5">
        <Segmented
          value={type}
          onChange={setType}
          options={[
            ...(isAdmin ? [{ value: 'all', label: 'Всем' }] : []),
            { value: 'roles', label: 'По ролям' },
            { value: 'groups', label: 'По группам' },
            { value: 'users', label: 'Выбрать людей' },
          ]}
        />
      </Field>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={type} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-3">
          {type === 'roles' && (
            <div className="flex flex-wrap gap-2">
              {(isAdmin ? ROLE_CHOICES_ADMIN : ROLE_CHOICES_COACH).map((r) => (
                <Chip key={r} active={roles.includes(r)} onClick={() => toggle(roles, setRoles, r)}>
                  {ROLES[r]}
                </Chip>
              ))}
            </div>
          )}
          {type === 'groups' && (
            <div className="flex flex-wrap gap-2">
              {groups.length === 0 && <p className="text-sm text-slate-400">{isCoach ? 'Вы пока не ведёте ни одной группы' : 'В клубе пока нет групп'}</p>}
              {groups.map((g) => (
                <Chip key={g.id} active={groupIds.includes(g.id)} onClick={() => toggle(groupIds, setGroupIds, g.id)}>
                  <span className="size-2 rounded-full" style={{ background: refs.directionById[g.direction_id]?.color }} />
                  {g.name}
                </Chip>
              ))}
            </div>
          )}
          {type === 'users' && (
            <div className="rounded-2xl border border-slate-200">
              <div className="border-b border-slate-100 p-2">
                <SearchInput value={q} onChange={setQ} placeholder="Найти человека" />
              </div>
              <div className="max-h-56 overflow-y-auto p-1.5">
                {contacts
                  .filter((c) => c.full_name.toLowerCase().includes(q.toLowerCase()))
                  .map((c) => {
                    const on = userIds.includes(c.id)
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => toggle(userIds, setUserIds, c.id)}
                        className={clsx('flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition', on ? 'bg-slate-100' : 'hover:bg-slate-50')}
                      >
                        <span className={clsx('flex size-5 items-center justify-center rounded-md border-2', on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300')}>
                          {on && <Check className="size-3" strokeWidth={3} />}
                        </span>
                        <Avatar name={c.full_name} size="xs" />
                        <span className="flex-1 truncate text-sm font-medium text-slate-800">{c.full_name}</span>
                        <span className="text-xs text-slate-400">{ROLES[c.role]}</span>
                      </button>
                    )
                  })}
              </div>
            </div>
          )}
          {type === 'all' && <p className="text-sm text-slate-500">Все активные пользователи клуба: сотрудники, тренеры, спортсмены и родители.</p>}
        </motion.div>
      </AnimatePresence>

      <motion.div layout className="mt-4 flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3">
        <div className="flex -space-x-2">
          {(preview?.sample || []).slice(0, 4).map((n) => (
            <Avatar key={n} name={n} size="xs" className="ring-2 ring-white" />
          ))}
          {!preview?.sample?.length && <Users className="size-5 text-slate-400" />}
        </div>
        <p className="text-sm text-slate-600">
          Получат <b className="text-slate-900 tabular-nums">{count}</b> {pluralize(count, ['человек', 'человека', 'человек'])}
          {preview && channels.includes('email') && (
            <>
              {' '}
              · с email: <b className="text-slate-900">{preview.with_email}</b>
            </>
          )}
        </p>
      </motion.div>
      <AudienceHint preview={preview} type={type} isCoach={isCoach} />

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          { v: 'in_app', icon: Bell, title: 'В приложении', text: 'Колокольчик уведомлений' },
          {
            v: 'email',
            icon: Mail,
            title: 'На email',
            text: mailStatus?.configured ? `Через ${mailStatus.host}` : isAdmin ? 'Почта не настроена — письма сохранятся в outbox' : 'Письмо на почту получателя',
          },
        ].map((c) => {
          const on = channels.includes(c.v)
          return (
            <button
              type="button"
              key={c.v}
              onClick={() => toggle(channels, setChannels, c.v)}
              className={clsx('flex cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition', on ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:border-slate-300')}
            >
              <span className={clsx('flex size-10 items-center justify-center rounded-xl', on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500')}>
                <c.icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-900">{c.title}</span>
                <span className="block truncate text-xs text-slate-500">{c.text}</span>
              </span>
              <span className={clsx('flex size-5 items-center justify-center rounded-full border-2', on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300')}>
                {on && <Check className="size-3" strokeWidth={3} />}
              </span>
            </button>
          )
        })}
      </div>

      <Field label="Тема" required className="mt-5">
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder="Например: изменение расписания на праздники" />
      </Field>
      <Field label="Текст" required className="mt-4">
        <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} placeholder="Напишите сообщение. Пустая строка — новый абзац." />
      </Field>

      <AnimatePresence>
        {showPreview && channels.includes('email') && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="mt-4 overflow-hidden">
            <EmailPreview subject={subject} body={body} author={user.full_name} club={user.club?.name} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {channels.includes('email') ? (
          <Button variant="ghost" icon={Eye} onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? 'Скрыть письмо' : 'Как выглядит письмо'}
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="lg"
          icon={Send}
          disabled={!canSend}
          loading={send.isPending}
          onClick={() => send.mutate({ subject: subject.trim(), body: body.trim(), audience, channels })}
        >
          Отправить {count > 0 && `· ${count}`}
        </Button>
      </div>
    </Card>
  )
}

const AUDIENCE_LABEL = (a) =>
  a.type === 'all' ? 'Всем' : a.type === 'roles' ? a.roles.map((r) => ROLES[r]).join(', ') : a.type === 'groups' ? `Группы: ${a.group_ids.length}` : `Выбрано: ${a.user_ids.length}`

function History() {
  const { data = [] } = useApi('broadcasts', '/broadcasts', null, { refetchInterval: 15_000 })
  return (
    <Card>
      <CardHeader title="История рассылок" description="Доставка писем обновляется автоматически" />
      {data.length === 0 && <EmptyState icon={Inbox} title="Рассылок ещё не было" className="py-10" />}
      <Stagger className="divide-y divide-slate-100">
        {data.map((b) => (
          <StaggerItem key={b.id} className="px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold text-slate-900">{b.subject}</p>
              <span className="shrink-0 text-xs text-slate-400">{fromNow(b.created_at)}</span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{b.body}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <Badge>
                <Users className="size-3" /> {AUDIENCE_LABEL(b.audience)} · {b.recipients_count}
              </Badge>
              {b.channels.includes('in_app') && (
                <Badge tone="brand">
                  <Bell className="size-3" /> в приложении
                </Badge>
              )}
              {b.emails_queued > 0 && (
                <>
                  {b.delivery.sent > 0 && <Badge tone="green"><CheckCheck className="size-3" /> доставлено {b.delivery.sent}</Badge>}
                  {b.delivery.saved > 0 && <Badge tone="amber"><Mail className="size-3" /> в outbox {b.delivery.saved}</Badge>}
                  {b.delivery.failed > 0 && <Badge tone="red"><X className="size-3" /> ошибок {b.delivery.failed}</Badge>}
                  {b.delivery.sent + b.delivery.saved + b.delivery.failed < b.emails_queued && <Badge><MailWarning className="size-3" /> отправляется…</Badge>}
                </>
              )}
            </div>
          </StaggerItem>
        ))}
      </Stagger>
    </Card>
  )
}

export default function Messages() {
  const { isAdmin } = useAuth()
  const { data: mailStatus } = useApi('mail-status', isAdmin ? '/mail/status' : null)
  return (
    <div>
      <PageHeader title="Рассылки" description="Сообщения спортсменам, родителям и команде — в приложение и на email" />
      <HelpBanner
        id="messages"
        title="Как отправить сообщение"
        steps={['Выберите получателей: роли, группы или конкретных людей — счётчик покажет, сколько человек получат', 'Отметьте каналы: уведомление в приложении и/или письмо на email', 'Напишите тему и текст, при желании посмотрите, как выглядит письмо, и нажмите «Отправить»']}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Composer mailStatus={mailStatus} />
        <History />
      </div>
    </div>
  )
}
