/**
 * Single WebSocket per browser tab, shared via context.
 * - exponential back-off reconnect, heartbeat ping
 * - presence (online users), typing indicators, unread counter
 * - incoming messages are merged into the React Query cache, so every screen updates live
 */
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { api, tokenStore } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'

const RealtimeContext = createContext(null)

function wsUrl() {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}/api/v1/ws?token=${encodeURIComponent(tokenStore.get() || '')}`
}

export function RealtimeProvider({ children }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()
  const wsRef = useRef(null)
  const listeners = useRef(new Set())
  const activeThread = useRef(null)
  const pathRef = useRef(location.pathname)
  const [status, setStatus] = useState('idle') // idle | connecting | open | closed
  const [online, setOnline] = useState(() => new Set())
  const [typing, setTyping] = useState({}) // threadId -> { ts, user_id } (truthy while someone types)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    pathRef.current = location.pathname
  }, [location.pathname])

  const refreshUnread = useCallback(() => {
    api.get('/chat/unread').then((r) => setUnread(r.data.total)).catch(() => {})
  }, [])

  const handle = useCallback(
    (evt) => {
      switch (evt.type) {
        case 'hello':
          setOnline(new Set(evt.online))
          break
        case 'presence':
          setOnline((s) => {
            const n = new Set(s)
            if (evt.online) n.add(evt.user_id)
            else n.delete(evt.user_id)
            return n
          })
          break
        case 'typing':
          setTyping((t) => ({ ...t, [evt.thread_id]: { ts: Date.now(), user_id: evt.user_id } }))
          break
        case 'message': {
          const m = evt.message
          // append to the open conversation cache (dedupe by id)
          // replace the optimistic copy (same client_id) and dedupe by server id
          qc.setQueryData(['chat-messages', m.thread_id], (old) => {
            if (!old) return old
            const rest = old.filter((x) => !(evt.client_id && x.client_id === evt.client_id) && x.id !== m.id)
            return [...rest, m]
          })
          qc.invalidateQueries({ queryKey: ['chat-threads'] })
          setTyping((t) => ({ ...t, [m.thread_id]: null }))
          if (m.sender_id !== user?.id) {
            const viewing = activeThread.current === m.thread_id && document.visibilityState === 'visible'
            if (!viewing) {
              setUnread((u) => u + 1)
              if (!pathRef.current.startsWith('/chat')) {
                const preview = m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body
                toast.message(m.thread_id < 0 ? 'Сообщение в чате команды' : 'Новое сообщение', {
                  description: m.sender_name && m.thread_id < 0 ? `${m.sender_name}: ${preview}` : preview,
                  action: { label: 'Открыть', onClick: () => navigate(`/chat?thread=${m.thread_id}`) },
                })
              }
            }
          }
          break
        }
        case 'notification': {
          // instant, like an SMS: the bell refreshes and a toast pops up in every open tab
          qc.invalidateQueries({ queryKey: ['notifications'] })
          if (evt.kind === 'chat') break // chat has its own toast above
          const url = evt.url && evt.url.startsWith('/') ? evt.url : null
          toast.message(evt.title, {
            description: evt.body ? (evt.body.length > 140 ? `${evt.body.slice(0, 140)}…` : evt.body) : undefined,
            duration: 8000,
            action: url ? { label: 'Открыть', onClick: () => navigate(url) } : undefined,
          })
          break
        }
        case 'read':
          qc.setQueryData(['chat-messages', evt.thread_id], (old) =>
            old?.map((x) => (x.sender_id !== evt.user_id && !x.read_at ? { ...x, read_at: new Date().toISOString() } : x)),
          )
          break
        default:
      }
      listeners.current.forEach((fn) => fn(evt))
    },
    [qc, user?.id, navigate],
  )

  useEffect(() => {
    if (!user?.club_id) return undefined
    let attempt = 0
    let stopped = false
    let heartbeat
    let retryTimer

    const connect = () => {
      setStatus('connecting')
      const ws = new WebSocket(wsUrl())
      wsRef.current = ws
      ws.onopen = () => {
        attempt = 0
        setStatus('open')
        refreshUnread()
        heartbeat = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'ping' })), 25_000)
      }
      ws.onmessage = (e) => {
        try {
          handle(JSON.parse(e.data))
        } catch {
          /* ignore malformed frames */
        }
      }
      ws.onclose = (e) => {
        clearInterval(heartbeat)
        setStatus('closed')
        if (stopped || e.code === 4401) return
        const delay = Math.min(30_000, 1000 * 2 ** attempt++) + Math.random() * 500
        retryTimer = setTimeout(connect, delay)
      }
    }
    connect()
    refreshUnread()
    return () => {
      stopped = true
      clearInterval(heartbeat)
      clearTimeout(retryTimer)
      wsRef.current?.close()
    }
  }, [user?.id, user?.club_id, handle, refreshUnread])

  // clear stale typing flags
  useEffect(() => {
    const t = setInterval(() => {
      setTyping((cur) => {
        const now = Date.now()
        const next = Object.fromEntries(Object.entries(cur).filter(([, v]) => v && now - v.ts < 3500))
        return Object.keys(next).length === Object.keys(cur).length ? cur : next
      })
    }, 1000)
    return () => clearInterval(t)
  }, [])

  const send = useCallback((payload) => {
    const ws = wsRef.current
    if (ws?.readyState === 1) {
      ws.send(JSON.stringify(payload))
      return true
    }
    return false
  }, [])

  const subscribe = useCallback((fn) => {
    listeners.current.add(fn)
    return () => listeners.current.delete(fn)
  }, [])

  const value = useMemo(
    () => ({
      status,
      online,
      typing,
      unread,
      send,
      subscribe,
      refreshUnread,
      setActiveThread: (id) => {
        activeThread.current = id
      },
      isOnline: (uid) => online.has(uid),
    }),
    [status, online, typing, unread, send, subscribe, refreshUnread],
  )

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext)
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider')
  return ctx
}
