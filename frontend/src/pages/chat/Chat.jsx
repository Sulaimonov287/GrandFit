import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { isSameDay, isToday, isYesterday, parseISO } from 'date-fns'
import { ArrowLeft, Check, CheckCheck, Clock, MessageSquarePlus, MessagesSquare, Send, Users, WifiOff } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { EASE_OUT } from '@/components/motion'
import { Avatar, Card, EmptyState, Modal, SearchInput, Segmented, Spinner } from '@/components/ui'
import { ROLES } from '@/lib/constants'
import { fmtDate, fmtTime, pluralize } from '@/lib/format'
import { useRealtime } from '@/realtime/RealtimeProvider'
import { toast } from 'sonner'

const ROLE_TONE = {
  coach: 'text-sky-600',
  club_admin: 'text-violet-600',
  manager: 'text-brand-600',
  athlete: 'text-emerald-600',
  parent: 'text-amber-600',
}

function dayLabel(iso) {
  const d = parseISO(iso)
  if (isToday(d)) return 'Сегодня'
  if (isYesterday(d)) return 'Вчера'
  return fmtDate(d, 'd MMMM')
}

function shortTime(iso) {
  if (!iso) return ''
  const d = parseISO(iso)
  return isToday(d) ? fmtTime(d) : fmtDate(d, 'd MMM')
}

function PresenceAvatar({ user, size = 'md', online }) {
  return (
    <div className="relative shrink-0">
      <Avatar name={user.full_name} size={size} />
      <AnimatePresence>
        {online && (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-white"
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-white px-4 py-3 shadow-sm ring-1 ring-slate-100">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-slate-400"
          animate={{ y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  )
}

const isGroup = (t) => t.kind === 'group'
const membersLabel = (n) => `${n} ${pluralize(n, ['участник', 'участника', 'участников'])}`
const threadTitle = (t) => (isGroup(t) ? t.title : t.peer.full_name)

function TeamAvatar({ size = 'md' }) {
  return (
    <span className={clsx('flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-sm', size === 'sm' ? 'size-8' : 'size-10')}>
      <Users className={size === 'sm' ? 'size-4' : 'size-5'} />
    </span>
  )
}

function ThreadAvatar({ thread, rt, size }) {
  return isGroup(thread) ? <TeamAvatar size={size} /> : <PresenceAvatar user={thread.peer} size={size} online={rt.isOnline(thread.peer.id)} />
}

const FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'group', label: 'Команды' },
  { value: 'direct', label: 'Личные' },
]

function ThreadList({ threads, activeId, onOpen, onNew, rt, loading }) {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const hasTeams = threads.some(isGroup)
  const filtered = threads.filter((t) => (kind === 'all' || t.kind === kind) && threadTitle(t).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4">
        <h2 className="text-lg font-bold text-slate-900">Сообщения</h2>
        <motion.button
          whileHover={{ rotate: 8, scale: 1.05 }}
          whileTap={{ scale: 0.92 }}
          onClick={onNew}
          title="Новый диалог"
          className="flex size-9 cursor-pointer items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-600/30"
        >
          <MessageSquarePlus className="size-4.5" />
        </motion.button>
      </div>
      <div className="space-y-2.5 p-3">
        <SearchInput value={q} onChange={setQ} placeholder="Поиск диалога" />
        {hasTeams && <Segmented size="sm" value={kind} onChange={setKind} options={FILTERS} />}
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {loading && <Spinner />}
        {!loading && filtered.length === 0 && (
          <EmptyState icon={MessagesSquare} title={kind === 'group' ? 'Нет командных чатов' : 'Диалогов пока нет'} description="Начните переписку с тренером, одноклубником или командой" />
        )}
        {filtered.map((t, i) => {
          const isTyping = !!rt.typing[t.id]
          return (
            <motion.button
              key={t.id}
              layout
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i, 10) * 0.03, ease: EASE_OUT }}
              onClick={() => onOpen(t.id)}
              className={clsx(
                'relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors',
                activeId === t.id ? 'bg-brand-50' : 'hover:bg-slate-50',
              )}
            >
              {activeId === t.id && <motion.span layoutId="thread-active" className="absolute inset-y-2 left-0 w-1 rounded-full bg-brand-600" />}
              <ThreadAvatar thread={t} rt={rt} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                    <span className="truncate">{threadTitle(t)}</span>
                    {isGroup(t) && <span className="shrink-0 rounded bg-brand-50 px-1 py-px text-[10px] font-bold text-brand-700">КОМАНДА</span>}
                  </p>
                  <span className="shrink-0 text-[11px] text-slate-400">{shortTime(t.last_message?.created_at)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className={clsx('truncate text-[13px]', isTyping ? 'font-medium text-brand-600' : t.unread ? 'font-medium text-slate-800' : 'text-slate-500')}>
                    {isTyping
                      ? 'печатает…'
                      : t.last_message
                        ? isGroup(t)
                          ? `${t.last_message.sender_id === user.id ? 'Вы' : t.last_message.sender_name?.split(' ')[1] || t.last_message.sender_name}: ${t.last_message.body}`
                          : t.last_message.body
                        : isGroup(t)
                          ? `${membersLabel(t.group.members)} · напишите первым`
                          : <span className={ROLE_TONE[t.peer.role]}>{ROLES[t.peer.role]}</span>}
                  </p>
                  {t.unread > 0 && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white"
                    >
                      {t.unread}
                    </motion.span>
                  )}
                </div>
              </div>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

function Conversation({ thread, onBack }) {
  const { user } = useAuth()
  const rt = useRealtime()
  const qc = useQueryClient()
  const scrollRef = useRef(null)
  const typingSent = useRef(0)
  const [text, setText] = useState('')
  const key = ['chat-messages', thread.id]
  const { data: messages = [], isLoading } = useApi('chat-messages', `/chat/threads/${thread.id}/messages`, null, {
    queryKey: key,
    staleTime: Infinity,
  })
  const group = isGroup(thread)
  const { data: members = [] } = useApi('chat-members', group ? `/chat/threads/${thread.id}/members` : null, null, { staleTime: 60_000 })
  const [membersOpen, setMembersOpen] = useState(false)
  const nameOf = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m.full_name])), [members])
  const peerOnline = group ? false : rt.isOnline(thread.peer.id)
  const typingInfo = rt.typing[thread.id]
  const peerTyping = !!typingInfo
  const typingName = group && typingInfo ? (nameOf[typingInfo.user_id] || '').split(' ')[1] || nameOf[typingInfo.user_id] : null
  const onlineCount = group ? members.filter((m) => m.id !== user.id && rt.isOnline(m.id)).length : 0

  // mark as read when opened & whenever a new incoming message arrives while viewing
  const lastIncoming = [...messages].reverse().find((m) => m.sender_id !== user.id && !m.read_at)?.id
  useEffect(() => {
    rt.setActiveThread(thread.id)
    return () => rt.setActiveThread(null)
  }, [thread.id, rt])
  useEffect(() => {
    if (!lastIncoming && !thread.unread) return
    api.post(`/chat/threads/${thread.id}/read`).then(() => {
      qc.invalidateQueries({ queryKey: ['chat-threads'] })
      rt.refreshUnread()
    })
  }, [lastIncoming, thread.id, thread.unread, qc, rt])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: messages.length > 50 ? 'auto' : 'smooth' })
  }, [messages.length, peerTyping])

  const loadOlder = async () => {
    const first = messages[0]
    if (!first) return
    const el = scrollRef.current
    const prevHeight = el.scrollHeight
    const { data } = await api.get(`/chat/threads/${thread.id}/messages`, { params: { before_id: first.id } })
    if (!data.length) return toast.info('Это начало переписки')
    qc.setQueryData(key, (old) => [...data, ...(old || [])])
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight - prevHeight
    })
  }

  const send = async () => {
    const body = text.trim()
    if (!body) return
    setText('')
    const clientId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const optimistic = { id: clientId, client_id: clientId, thread_id: thread.id, sender_id: user.id, body, created_at: new Date().toISOString(), pending: true }
    qc.setQueryData(key, (old) => [...(old || []), optimistic])
    const viaSocket = rt.send({ type: 'message', thread_id: thread.id, body, client_id: clientId })
    if (!viaSocket) {
      // fallback to REST when the socket is reconnecting
      try {
        const { data } = await api.post(`/chat/threads/${thread.id}/messages`, { body })
        qc.setQueryData(key, (old) => [...(old || []).filter((m) => m.client_id !== clientId && m.id !== data.id), data])
      } catch (e) {
        toast.error(errorMessage(e))
        qc.setQueryData(key, (old) => (old || []).map((m) => (m.client_id === clientId ? { ...m, failed: true } : m)))
      }
    }
    qc.invalidateQueries({ queryKey: ['chat-threads'] })
  }

  const onType = (v) => {
    setText(v)
    if (Date.now() - typingSent.current > 2000) {
      typingSent.current = Date.now()
      rt.send({ type: 'typing', thread_id: thread.id })
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* header */}
      <div className="flex items-center gap-3 border-b border-slate-100 bg-white/80 px-4 py-3 backdrop-blur">
        <button onClick={onBack} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden">
          <ArrowLeft className="size-5" />
        </button>
        <ThreadAvatar thread={thread} rt={rt} />
        <button type="button" onClick={() => group && setMembersOpen(true)} className={clsx('min-w-0 flex-1 text-left', group && 'cursor-pointer')}>
          <p className="truncate font-semibold text-slate-900">{threadTitle(thread)}</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={peerTyping ? 'typing' : peerOnline || onlineCount ? 'on' : 'off'}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className={clsx('truncate text-xs', peerTyping ? 'font-medium text-brand-600' : peerOnline ? 'text-emerald-600' : 'text-slate-500')}
            >
              {group
                ? peerTyping
                  ? `${typingName || 'Кто-то'} печатает…`
                  : `${membersLabel(thread.group.members)}${onlineCount ? ` · ${onlineCount} в сети` : ''}`
                : peerTyping
                  ? 'печатает…'
                  : peerOnline
                    ? 'в сети'
                    : `${ROLES[thread.peer.role]}${thread.peer.subtitle ? ` · ${thread.peer.subtitle}` : ''}`}
            </motion.p>
          </AnimatePresence>
        </button>
        {group && (
          <button onClick={() => setMembersOpen(true)} title="Участники" className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">
            <Users className="size-4.5" />
          </button>
        )}
        {rt.status !== 'open' && (
          <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
            <WifiOff className="size-3.5" /> переподключение
          </span>
        )}
      </div>

      {/* messages */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,rgb(148_163_184/0.18)_1px,transparent_0)] bg-[length:22px_22px] px-4 py-5 sm:px-6"
      >
        {isLoading && <Spinner />}
        {messages.length >= 50 && (
          <div className="mb-4 text-center">
            <button onClick={loadOlder} className="cursor-pointer rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-500 shadow-sm ring-1 ring-slate-200 hover:text-slate-800">
              Загрузить ранние сообщения
            </button>
          </div>
        )}
        {!isLoading && messages.length === 0 && (
          <EmptyState
            icon={group ? Users : MessagesSquare}
            title={group ? `Чат команды «${thread.title}»` : 'Начните разговор'}
            description={group ? 'Здесь общаются тренер, спортсмены и родители группы. Напишите первое сообщение!' : `Напишите первое сообщение — ${thread.peer.full_name} получит его мгновенно`}
          />
        )}
        <div className="space-y-1.5">
          {messages.map((m, i) => {
            const mine = m.sender_id === user.id
            const prev = messages[i - 1]
            const newDay = !prev || !isSameDay(parseISO(prev.created_at), parseISO(m.created_at))
            const grouped = prev && !newDay && prev.sender_id === m.sender_id
            return (
              <div key={m.client_id || m.id}>
                {newDay && (
                  <div className="my-4 flex justify-center">
                    <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm ring-1 ring-slate-200/70">{dayLabel(m.created_at)}</span>
                  </div>
                )}
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.25, ease: EASE_OUT }}
                  style={{ transformOrigin: mine ? 'bottom right' : 'bottom left' }}
                  className={clsx('flex items-end gap-2', mine ? 'justify-end' : 'justify-start', !grouped && 'pt-1.5')}
                >
                  {group && !mine && (
                    <span className="w-7 shrink-0">{!(messages[i + 1] && messages[i + 1].sender_id === m.sender_id && isSameDay(parseISO(messages[i + 1].created_at), parseISO(m.created_at))) && <Avatar name={m.sender_name || '?'} size="xs" />}</span>
                  )}
                  <div
                    className={clsx(
                      'relative max-w-[78%] px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap shadow-sm sm:max-w-[65%]',
                      mine
                        ? 'gradient-brand rounded-2xl rounded-br-md text-white'
                        : 'rounded-2xl rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-100',
                      m.failed && 'opacity-60 ring-2 ring-rose-400',
                    )}
                  >
                    {group && !mine && !grouped && <span className="mb-0.5 block text-[12px] font-semibold text-brand-700">{m.sender_name}</span>}
                    <span className="break-words" translate="no">{m.body}</span>
                    <span className={clsx('ml-2 inline-flex translate-y-0.5 items-center gap-0.5 text-[10.5px]', mine ? 'text-white/70' : 'text-slate-400')}>
                      {fmtTime(m.created_at)}
                      {mine &&
                        (m.pending ? (
                          <Clock className="size-3" />
                        ) : m.read_at ? (
                          <CheckCheck className="size-3.5 text-white" />
                        ) : (
                          <Check className="size-3.5" />
                        ))}
                    </span>
                  </div>
                </motion.div>
              </div>
            )
          })}
          <AnimatePresence>
            {peerTyping && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} className="flex pt-1.5">
                <TypingDots />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {group && <MembersModal open={membersOpen} onClose={() => setMembersOpen(false)} members={members} title={thread.title} />}

      {/* composer */}
      <div className="border-t border-slate-100 bg-white p-3 sm:p-4">
        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 transition focus-within:border-brand-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-100">
          <textarea
            value={text}
            onChange={(e) => onType(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            rows={1}
            placeholder={group ? `Сообщение команде «${thread.title}»…` : 'Сообщение…'}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2.5 text-base text-slate-900 caret-brand-500 outline-none placeholder:text-slate-400 sm:text-sm"
            style={{ fieldSizing: 'content' }}
          />
          <motion.button
            whileTap={{ scale: 0.88 }}
            whileHover={{ scale: 1.05 }}
            disabled={!text.trim()}
            onClick={send}
            className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-brand-600 text-white shadow-md shadow-brand-600/30 transition disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
          >
            <Send className="size-4.5 -translate-x-px translate-y-px" />
          </motion.button>
        </div>
      </div>
    </div>
  )
}

function MembersModal({ open, onClose, members, title }) {
  const rt = useRealtime()
  const { user } = useAuth()
  const [, setParams] = useSearchParams()
  const order = ['coach', 'club_admin', 'manager', 'athlete', 'parent']
  const sorted = [...members].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.full_name.localeCompare(b.full_name))
  return (
    <Modal open={open} onClose={onClose} title={title} description={membersLabel(members.length)} size="sm">
      <div className="max-h-[60vh] space-y-0.5 overflow-y-auto">
        {sorted.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
            <PresenceAvatar user={m} size="sm" online={rt.isOnline(m.id)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-800">{m.full_name}{m.id === user.id && <span className="text-slate-400"> (вы)</span>}</p>
              <p className={clsx('truncate text-xs', ROLE_TONE[m.role])}>{ROLES[m.role]}</p>
            </div>
            {m.id !== user.id && (
              <button
                onClick={() => {
                  onClose()
                  setParams({ user: m.id })
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
              >
                Написать
              </button>
            )}
          </div>
        ))}
      </div>
    </Modal>
  )
}

function NewChatModal({ open, onClose, onPick, teams = [], onOpenTeam }) {
  const rt = useRealtime()
  const { isStaff } = useAuth()
  const [q, setQ] = useState('')
  const { data: contacts = [], isLoading } = useApi('chat-contacts', '/chat/contacts', null, { enabled: open })
  const filtered = contacts.filter((c) => c.full_name.toLowerCase().includes(q.toLowerCase()))
  const groups = useMemo(() => {
    const order = ['coach', 'club_admin', 'manager', 'athlete', 'parent']
    return order.map((role) => ({ role, items: filtered.filter((c) => c.role === role) })).filter((g) => g.items.length)
  }, [filtered])

  return (
    <Modal open={open} onClose={onClose} title="Новый диалог" description="Тренеры, администрация, одноклубники и чаты команд" size="sm">
      <SearchInput value={q} onChange={setQ} placeholder="Найти человека" />
      <div className="mt-3 max-h-[55vh] space-y-4 overflow-y-auto">
        {!q && teams.length > 0 && (
          <div>
            <p className="mb-1 px-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Чаты команд</p>
            {teams.map((t) => (
              <button key={t.id} onClick={() => onOpenTeam(t.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50">
                <TeamAvatar size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{t.title}</p>
                  <p className="truncate text-xs text-slate-500">{membersLabel(t.group.members)}</p>
                </div>
              </button>
            ))}
          </div>
        )}
        {isLoading && <Spinner />}
        {!isLoading && filtered.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Нет доступных контактов</p>}
        {groups.map((g) => (
          <div key={g.role}>
            <p className="mb-1 px-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{g.role === 'athlete' && !isStaff ? 'Одноклубники' : g.role === 'parent' && !isStaff ? 'Родители команды' : ROLES[g.role]}</p>
            {g.items.map((c) => (
              <button key={c.id} onClick={() => onPick(c.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50">
                <PresenceAvatar user={c} size="sm" online={rt.isOnline(c.id)} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{c.full_name}</p>
                  {c.subtitle && <p className="truncate text-xs text-slate-500">{c.subtitle}</p>}
                </div>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  )
}

export default function Chat() {
  const rt = useRealtime()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [newOpen, setNewOpen] = useState(false)
  const { data: threads = [], isLoading } = useApi('chat-threads', '/chat/threads', null, { queryKey: ['chat-threads'], refetchInterval: 60_000 })
  const activeId = Number(params.get('thread')) || null
  const active = threads.find((t) => t.id === activeId)

  // deep link: /chat?user=<id> opens (or creates) the conversation with that user
  const targetUser = Number(params.get('user')) || null
  useEffect(() => {
    if (!targetUser) return
    api
      .post('/chat/threads', { user_id: targetUser })
      .then(({ data }) => {
        qc.invalidateQueries({ queryKey: ['chat-threads'] })
        setParams({ thread: data.id }, { replace: true })
      })
      .catch((e) => toast.error(errorMessage(e)))
  }, [targetUser, qc, setParams])

  const pick = async (userId) => {
    setNewOpen(false)
    setParams({ user: userId })
  }

  return (
    <div className="-mx-4 -my-6 sm:mx-0 sm:my-0">
      <Card className="flex h-[calc(100dvh-4rem)] overflow-hidden rounded-none sm:h-[calc(100dvh-8.5rem)] sm:rounded-2xl">
        <div className={clsx('w-full shrink-0 border-r border-slate-100 md:block md:w-[320px] lg:w-[360px]', active ? 'hidden' : 'block')}>
          <ThreadList threads={threads} activeId={activeId} onOpen={(id) => setParams({ thread: id })} onNew={() => setNewOpen(true)} rt={rt} loading={isLoading} />
        </div>
        <div className={clsx('min-w-0 flex-1 bg-slate-50/50', active ? 'block' : 'hidden md:block')}>
          <AnimatePresence mode="wait">
            {active ? (
              <motion.div key={active.id} className="h-full" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE_OUT }}>
                <Conversation thread={active} onBack={() => setParams({})} />
              </motion.div>
            ) : (
              <motion.div key="empty" className="flex h-full items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <EmptyState icon={MessagesSquare} title="Выберите диалог" description="Сообщения доставляются мгновенно через WebSocket" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Card>
      <NewChatModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onPick={pick}
        teams={threads.filter(isGroup)}
        onOpenTeam={(id) => {
          setNewOpen(false)
          setParams({ thread: id })
        }}
      />
    </div>
  )
}
