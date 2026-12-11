import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowUp, Check, History, KeyRound, Loader2, MessageSquarePlus, Sparkles, Square, Trash2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, errorMessage, tokenStore } from '@/api/client'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Markdown } from '@/components/Markdown'
import { ExerciseChips } from '@/components/exercise3d/ExerciseDemo'
import { getLang } from '@/i18n'
import { EASE_OUT } from '@/components/motion'
import { fromNow } from '@/lib/format'

const TOOL_LABELS = {
  get_my_profile: 'Профиль',
  get_club_info: 'Информация о клубе',
  get_my_schedule: 'Расписание',
  get_my_athlete_overview: 'Абонемент и группы',
  get_my_plans: 'Планы',
  get_my_day: '«Мой день»',
  add_food_to_my_ration: 'Добавлено в рацион',
  add_my_event: 'Добавлено в «Мой день»',
  update_my_daily_log: 'Дневник обновлён',
  search_athletes: 'Поиск спортсмена',
  get_club_summary: 'Показатели клуба',
}

const SUGGESTIONS = {
  home: ['Составь мне тренировку дома на сегодня', 'Какой у меня план питания?', 'Добавь в рацион банан на перекус', 'Я выпил 2 стакана воды', 'Запиши вес 72 кг'],
  member: ['Когда моя следующая тренировка?', 'Сколько занятий осталось в абонементе?', 'Добавь в рацион банан на перекус', 'Я выпил 2 стакана воды', 'Как написать тренеру?'],
  coach: ['Какие у меня занятия на этой неделе?', 'Найди спортсмена Каримов', 'Как зарегистрировать спортсмена в мою группу?', 'Как отметить посещаемость?'],
  admin: ['Как дела в клубе сегодня?', 'У кого скоро закончатся абонементы?', 'Как принять заявку тренера?', 'Как подключить почту Gmail?'],
}

/** POST + read Server-Sent Events from the response body (EventSource can't send auth headers). */
async function streamChat(body, { signal, onEvent }) {
  const res = await fetch('/api/v1/assistant/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenStore.get()}` },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.detail || `Ошибка ${res.status}`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      if (chunk.startsWith('data: ')) onEvent(JSON.parse(chunk.slice(6)))
    }
  }
}

/** Shown to club admins in the built-in mode: how to switch on the full Claude AI. */
function SetupCard() {
  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <KeyRound className="size-4 text-amber-600" /> Сейчас базовый режим
      </div>
      <p className="mt-1.5">
        Ассистент уже работает: отвечает по данным клуба и выполняет простые действия. Чтобы он понимал любые вопросы, вставьте ключ с{' '}
        <a className="font-semibold text-brand-600 underline" href="https://platform.claude.com" target="_blank" rel="noreferrer">
          platform.claude.com
        </a>{' '}
        в <code className="rounded bg-white px-1">backend/.env</code> → <code className="rounded bg-white px-1">ANTHROPIC_API_KEY=</code>. Перезапуск не нужен.
      </p>
    </div>
  )
}

function ToolPill({ label, done }) {
  return (
    <motion.span
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', done ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-50 text-brand-700')}
    >
      {done ? <Check className="size-3" strokeWidth={3} /> : <Loader2 className="size-3 animate-spin" />}
      {label}
      {!done && '…'}
    </motion.span>
  )
}

function Bubble({ msg, onNavigate }) {
  if (msg.role === 'user') {
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#111318] px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-white dark:bg-brand-600">{msg.content}</div>
      </motion.div>
    )
  }
  const streaming = msg.streaming && !msg.content
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2.5">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#111318] text-[#E3B341]">
        <Sparkles className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 text-sm leading-relaxed text-slate-700">
        {msg.tools?.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {msg.tools.map((t, i) => (
              <ToolPill key={i} label={t.label} done={!msg.streaming || i < msg.tools.length - 1 || !!msg.content} />
            ))}
          </div>
        )}
        {streaming && !msg.tools?.length && (
          <span className="inline-flex gap-1 py-2">
            {[0, 1, 2].map((i) => (
              <motion.span key={i} className="size-1.5 rounded-full bg-slate-400" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }} />
            ))}
          </span>
        )}
        {msg.content && <div translate="no"><Markdown text={msg.content} onNavigate={onNavigate} /></div>}
        {!msg.streaming && msg.content && <ExerciseChips text={msg.content} />}
        {msg.streaming && msg.content && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-brand-500" />}
        {msg.error && <p className="mt-1 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{msg.error}</p>}
      </div>
    </motion.div>
  )
}

export function AssistantPanel({ open, onClose }) {
  const auth = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const scrollRef = useRef(null)
  const inputRef = useRef(null)
  const abortRef = useRef(null)
  const [view, setView] = useState('chat') // chat | history
  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const { data: status } = useApi('assistant-status', open ? '/assistant/status' : null, null, {
    staleTime: 5_000,
    // until a key is added, re-check every 5 s so the panel turns on by itself
    refetchInterval: (q) => (q.state.data?.mode === 'claude' ? false : 15_000),
  })
  const { data: history = [], refetch: refetchHistory } = useApi('assistant-history', open && view === 'history' ? '/assistant/conversations' : null)
  const role = auth.isHome ? 'home' : auth.isMember ? 'member' : auth.isCoach ? 'coach' : 'admin'

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 250)
  }, [open])
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const patchLast = (fn) => setMessages((list) => list.map((m, i) => (i === list.length - 1 ? fn(m) : m)))

  const go = useCallback(
    (path) => {
      navigate(path)
      if (window.innerWidth < 768) onClose()
    },
    [navigate, onClose],
  )

  const send = async (raw) => {
    const message = (raw ?? text).trim()
    if (!message || busy) return
    setText('')
    setBusy(true)
    setMessages((list) => [...list, { role: 'user', content: message }, { role: 'assistant', content: '', tools: [], streaming: true }])
    const controller = new AbortController()
    abortRef.current = controller
    try {
      await streamChat(
        { message, conversation_id: conversationId, page: location.pathname, lang: getLang() },
        {
          signal: controller.signal,
          onEvent: (e) => {
            if (e.type === 'start') setConversationId(e.conversation_id)
            else if (e.type === 'text') patchLast((m) => ({ ...m, content: m.content + e.delta }))
            else if (e.type === 'tool') patchLast((m) => ({ ...m, tools: [...m.tools, { name: e.name, label: e.label }] }))
            else if (e.type === 'changed') ['plans', 'my-day', 'my-week', 'cabinet'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
            else if (e.type === 'error') patchLast((m) => ({ ...m, error: e.detail }))
          },
        },
      )
    } catch (err) {
      if (err.name !== 'AbortError') patchLast((m) => ({ ...m, error: err.message || errorMessage(err) }))
    } finally {
      patchLast((m) => ({ ...m, streaming: false }))
      setBusy(false)
      abortRef.current = null
    }
  }

  const openConversation = async (id) => {
    const { data } = await api.get(`/assistant/conversations/${id}/messages`)
    setConversationId(id)
    setMessages(data.map((m) => ({ role: m.role, content: m.content, tools: (m.tools_used || []).map((n) => ({ name: n, label: TOOL_LABELS[n] || n })) })))
    setView('chat')
  }
  const newChat = () => {
    abortRef.current?.abort()
    setConversationId(null)
    setMessages([])
    setView('chat')
  }
  const removeConversation = async (id) => {
    await api.delete(`/assistant/conversations/${id}`)
    if (id === conversationId) newChat()
    refetchHistory()
  }

  const firstName = auth.user?.full_name?.split(' ')[1] || auth.user?.full_name

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-[55] bg-slate-950/20 md:bg-transparent" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            initial={{ x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.6 }}
            transition={{ duration: 0.42, ease: EASE_OUT }}
            className="fixed inset-y-0 right-0 z-[56] flex w-full flex-col border-l border-slate-200 bg-white shadow-pop sm:w-[440px] sm:rounded-l-3xl"
          >
            {/* header */}
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#111318] text-[#E3B341]">
                <Sparkles className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[15px] font-bold text-slate-900">Ассистент GrandFit</p>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className={clsx('size-1.5 rounded-full', status?.mode === 'local' ? 'bg-sky-500' : 'bg-emerald-500')} />
                  {status?.mode === 'claude' ? 'ИИ Claude · знает ваш клуб' : status?.mode === 'ollama' ? 'Нейросеть на этом компьютере' : 'Базовый режим'}
                </p>
              </div>
              <button onClick={() => setView(view === 'history' ? 'chat' : 'history')} title="История" className={clsx('cursor-pointer rounded-lg p-2 transition', view === 'history' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-100')}>
                <History className="size-4.5" />
              </button>
              <button onClick={newChat} title="Новый диалог" className="cursor-pointer rounded-lg p-2 text-slate-500 transition hover:bg-slate-100">
                <MessageSquarePlus className="size-4.5" />
              </button>
              <button onClick={onClose} title="Закрыть" className="cursor-pointer rounded-lg p-2 text-slate-500 transition hover:bg-slate-100">
                <X className="size-4.5" />
              </button>
            </div>

            {/* body */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto">
              {view === 'history' ? (
                <div className="p-3">
                  <p className="px-2 pb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">Прошлые диалоги</p>
                  {history.length === 0 && <p className="px-2 py-8 text-center text-sm text-slate-400">Пока пусто</p>}
                  {history.map((c) => (
                    <div key={c.id} className="group flex items-center gap-2 rounded-xl px-2 hover:bg-slate-50">
                      <button onClick={() => openConversation(c.id)} className="min-w-0 flex-1 cursor-pointer py-2.5 text-left">
                        <p className="truncate text-sm font-medium text-slate-800">{c.title}</p>
                        <p className="text-xs text-slate-400">{fromNow(c.updated_at)}</p>
                      </button>
                      <button onClick={() => removeConversation(c.id)} className="cursor-pointer rounded-lg p-1.5 text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-600">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : messages.length === 0 ? (
                <div className="px-5 pt-8 pb-4">
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
                    <p className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.03em] text-slate-900">
                      {firstName}, чем помочь?
                    </p>
                    <p className="mt-2 text-sm text-slate-500">{auth.isHome ? 'Спросите про тренировки дома, питание, вес и прогресс — или попросите составить план.' : 'Спросите про расписание, абонемент, клуб, где что находится — или попросите что-то сделать.'}</p>
                  </motion.div>
                  {status?.mode === 'local' && auth.isAdmin && <SetupCard />}
                  <div className="mt-6 space-y-2">
                    {SUGGESTIONS[role].map((s, i) => (
                      <motion.button
                        key={s}
                        initial={{ opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.1 + i * 0.05, ease: EASE_OUT }}
                        onClick={() => send(s)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-sm text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        {s}
                        <ArrowUp className="size-3.5 rotate-45 text-slate-400" />
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5 px-4 py-5">
                  {messages.map((m, i) => (
                    <Bubble key={i} msg={m} onNavigate={go} />
                  ))}
                </div>
              )}
            </div>

            {/* composer */}
            {status?.configured !== false && view === 'chat' && (
              <div className="border-t border-slate-100 p-3">
                <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-1.5 transition focus-within:border-brand-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-100">
                  <textarea
                    ref={inputRef}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        send()
                      }
                    }}
                    rows={1}
                    maxLength={4000}
                    placeholder="Спросите что угодно…"
                    className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-3 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    style={{ fieldSizing: 'content' }}
                  />
                  {busy ? (
                    <button onClick={() => abortRef.current?.abort()} title="Остановить" className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-slate-200 text-slate-700 transition hover:bg-slate-300">
                      <Square className="size-3.5 fill-current" />
                    </button>
                  ) : (
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      disabled={!text.trim()}
                      onClick={() => send()}
                      className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#111318] text-white transition disabled:cursor-not-allowed disabled:bg-slate-300 dark:bg-brand-600"
                    >
                      <ArrowUp className="size-4.5" />
                    </motion.button>
                  )}
                </div>
                <p className="mt-1.5 px-1 text-center text-[11px] text-slate-400">ИИ может ошибаться — важное проверяйте. Ctrl+J — открыть/закрыть.</p>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Floating launcher shown on every app page. */
export function AssistantLauncher({ onOpen }) {
  // in the chat the button would cover the «send» button — the assistant stays on Ctrl+J
  const { pathname } = useLocation()
  if (pathname.startsWith('/chat')) return null
  return (
    <motion.button
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ delay: 0.6, type: 'spring', stiffness: 260, damping: 18 }}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.94 }}
      onClick={onOpen}
      title="Ассистент (Ctrl+J)"
      aria-label="Спросить ИИ"
      className="group fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex size-13 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#111318] text-sm font-semibold text-white shadow-[0_12px_30px_-8px_rgba(17,19,24,0.6)] ring-1 ring-white/10 sm:right-5 sm:bottom-5 sm:h-12 sm:w-auto sm:pr-4.5 sm:pl-3.5"
    >
      <span className="relative flex size-6 items-center justify-center">
        <motion.span className="absolute inset-0 rounded-full bg-[#E3B341]/30" animate={{ scale: [1, 1.7], opacity: [0.6, 0] }} transition={{ duration: 2.2, repeat: Infinity }} />
        <Sparkles className="relative size-4 text-[#E3B341]" />
      </span>
      <span className="hidden sm:inline">Спросить ИИ</span>
    </motion.button>
  )
}
