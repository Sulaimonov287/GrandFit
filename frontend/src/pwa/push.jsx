import clsx from 'clsx'
import { BellOff, BellRing, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import { toast } from 'sonner'
import { InstallApp, platform } from '@/pwa/install'

/*
 * Web Push: reminders about training, chat messages and freed waitlist seats arrive on the
 * phone / computer even when GrandFit is closed.
 * - Android / computer (Chrome, Edge, Firefox): works in the browser and in the installed site.
 * - iPhone: only in GrandFit added to the Home Screen (Apple's rule, iOS 16.4+).
 * - Inside the Android app (WebView) web push is not available, so the switch is hidden there.
 */

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true

export const pushSupport = () => {
  if (platform.inApp) return 'unsupported'
  if (platform.ios && !standalone()) return 'ios-install' // needs the Home Screen app first
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  return 'ok'
}

const urlB64ToUint8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration()
  return existing || navigator.serviceWorker.register('/sw.js')
}

async function currentSubscription() {
  if (pushSupport() !== 'ok') return null
  const reg = await registration()
  return reg.pushManager.getSubscription()
}

/*
 * The browser holds one push subscription, shared by every account signed in on it. Logout drops it
 * (a shared phone must not get the previous user's notifications), so the device remembers who turned
 * notifications on and turns them back on when that person signs in again — without asking twice.
 */
const PREFS_KEY = 'gf_push_users'
const CHANGED = 'gf-push-changed'
let currentUserId = null

const readPrefs = () => {
  try {
    return (JSON.parse(localStorage.getItem(PREFS_KEY)) || []).map(String)
  } catch {
    return []
  }
}
const rememberChoice = (on) => {
  if (!currentUserId) return
  const ids = new Set(readPrefs())
  if (on) ids.add(currentUserId)
  else ids.delete(currentUserId)
  localStorage.setItem(PREFS_KEY, JSON.stringify([...ids]))
}
const announce = () => window.dispatchEvent(new Event(CHANGED))

// subscribe / unsubscribe one at a time: logout of one account and login of the next can overlap
let queue = Promise.resolve()
const serial = (job) => {
  const run = queue.then(job, job)
  queue = run.catch(() => {})
  return run
}

async function subscribeThisDevice() {
  const reg = await registration()
  await navigator.serviceWorker.ready
  const { data } = await api.get('/push/public-key')
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(data.public_key) })
  const json = sub.toJSON()
  await api.post('/push/subscribe', { endpoint: json.endpoint, keys: json.keys, user_agent: navigator.userAgent.slice(0, 300) })
}

export async function enablePush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error(permission === 'denied' ? 'denied' : 'dismissed')
  await serial(subscribeThisDevice)
  rememberChoice(true)
  announce()
}

/** `forget`: the user turned notifications off themselves (logout keeps the choice for the next sign-in). */
export function disablePush({ silent = false, token = null, forget = false } = {}) {
  if (forget) rememberChoice(false)
  return serial(async () => {
    try {
      const sub = await currentSubscription()
      if (!sub) return
      // on logout the token is already cleared from storage: send the captured one
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined
      await api.post('/push/unsubscribe', { endpoint: sub.endpoint }, { headers }).catch(() => {})
      await sub.unsubscribe()
    } catch (e) {
      if (!silent) throw e
    } finally {
      announce()
    }
  })
}

/** Called by AuthContext whenever the signed-in user changes (null on logout). */
export function syncPushUser(userId) {
  currentUserId = userId ? String(userId) : null
  if (!currentUserId || pushSupport() !== 'ok' || Notification.permission !== 'granted') return
  if (!readPrefs().includes(currentUserId)) return
  serial(subscribeThisDevice)
    .then(announce)
    .catch(() => {})
}

/** state: 'loading' | 'on' | 'off' | 'denied' | 'ios-install' | 'unsupported' */
export function usePush() {
  const [state, setState] = useState('loading')
  const refresh = useCallback(async () => {
    const support = pushSupport()
    if (support !== 'ok') return setState(support)
    if (Notification.permission === 'denied') return setState('denied')
    try {
      const sub = await currentSubscription()
      if (!sub) return setState('off')
      const { data } = await api.get('/push/status', { params: { endpoint: sub.endpoint } })
      if (data.this_device) rememberChoice(true) // turned on before the device kept the choice
      setState(data.this_device ? 'on' : 'off')
    } catch {
      setState('off')
    }
  }, [])
  useEffect(() => {
    refresh()
    window.addEventListener(CHANGED, refresh)
    return () => window.removeEventListener(CHANGED, refresh)
  }, [refresh])

  const [busy, setBusy] = useState(false)
  const turnOn = async () => {
    setBusy(true)
    try {
      await enablePush()
      setState('on')
      toast.success('Уведомления включены')
    } catch (e) {
      if (e.message === 'denied') {
        setState('denied')
        toast.error('Уведомления запрещены в настройках браузера')
      } else if (e.message !== 'dismissed') {
        toast.error('Не удалось включить уведомления')
      }
    } finally {
      setBusy(false)
    }
  }
  const turnOff = async () => {
    setBusy(true)
    try {
      await disablePush({ forget: true })
      setState('off')
      toast.success('Уведомления выключены')
    } catch {
      toast.error('Не удалось выключить')
    } finally {
      setBusy(false)
    }
  }
  const test = async () => {
    try {
      await api.post('/push/test')
      toast.success('Отправили — уведомление придёт через пару секунд')
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Не удалось отправить')
    }
  }
  return { state, busy, turnOn, turnOff, test }
}

/** Compact row for the notifications dropdown */
export function PushSwitch() {
  const { state, busy, turnOn, turnOff, test } = usePush()
  if (state === 'loading' || state === 'unsupported') return null
  if (state === 'ios-install') {
    return (
      <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <p className="text-[13px] leading-snug text-slate-600">
          Чтобы уведомления приходили на iPhone, установите GrandFit на экран «Домой»:
        </p>
        <InstallApp compact className="mt-2 justify-start" />
      </div>
    )
  }
  if (state === 'denied') {
    return (
      <div className="flex items-start gap-2.5 border-b border-slate-100 bg-amber-50/60 px-4 py-3 text-[13px] leading-snug text-amber-800">
        <BellOff className="mt-0.5 size-4 shrink-0" />
        Уведомления запрещены. Разрешите их в настройках браузера для этого сайта.
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
      <BellRing className={clsx('size-4 shrink-0', state === 'on' ? 'text-emerald-600' : 'text-slate-400')} />
      <div className="min-w-0 flex-1 text-[13px] leading-tight">
        <p className="font-medium text-slate-800">На телефон / компьютер</p>
        <p className="text-slate-500">{state === 'on' ? 'Включены на этом устройстве' : 'Выключены'}</p>
      </div>
      {state === 'on' && (
        <button type="button" onClick={test} className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800">
          Тест
        </button>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={state === 'on'}
        aria-label="Уведомления на это устройство"
        disabled={busy}
        onClick={state === 'on' ? turnOff : turnOn}
        className={clsx('relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition', state === 'on' ? 'bg-emerald-500' : 'bg-slate-300', busy && 'opacity-60')}
      >
        <span className={clsx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', state === 'on' ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </div>
  )
}

const DISMISS_KEY = 'gf_push_prompt_dismissed'

/** One friendly card on the first screens: «Включите уведомления — напомним о тренировке». */
export function PushPrompt({ className }) {
  const { state, busy, turnOn } = usePush()
  const [hidden, setHidden] = useState(() => {
    const t = Number(localStorage.getItem(DISMISS_KEY) || 0)
    return Date.now() - t < 14 * 24 * 3600 * 1000 // asked again after two weeks
  })
  if (hidden || state !== 'off') return null
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
    setHidden(true)
  }
  return (
    <div className={clsx('relative flex flex-wrap items-center gap-3 rounded-2xl border border-brand-100 bg-gradient-to-r from-brand-50 to-white p-4 sm:flex-nowrap sm:pr-10', className)}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
        <BellRing className="size-5" />
      </span>
      <div className="min-w-0 flex-1 pr-6 sm:pr-0">
        <p className="text-[15px] font-semibold text-slate-900">Включите уведомления</p>
        <p className="text-[13px] leading-snug text-slate-600">Напомним о тренировке за час, сообщим о новом сообщении и освободившемся месте.</p>
      </div>
      <button
        type="button"
        onClick={turnOn}
        disabled={busy}
        className="w-full shrink-0 cursor-pointer rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60 sm:w-auto"
      >
        Включить
      </button>
      <button type="button" onClick={dismiss} aria-label="Скрыть" className="absolute top-2 right-2 cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600">
        <X className="size-4" />
      </button>
    </div>
  )
}
