import clsx from 'clsx'
import { Download, Monitor, PlusSquare, Share } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui'

// The Android app (Flutter) is built by GitHub Actions; the server redirects to the latest APK.
export const ANDROID_APK_URL = '/download/android'

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
export const platform = {
  ios: /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document),
  android: /Android/i.test(ua),
  // Safari itself (Chrome/Firefox/Edge on iOS add CriOS/FxiOS/EdgiOS)
  iosSafari: /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/i.test(ua),
  inApp: /GrandFitApp/i.test(ua),
}

const standalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true)

// Chrome/Edge (desktop, Android) fire this once; keep it for the "install" button
let deferredPrompt = null
const listeners = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferredPrompt = e
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    listeners.forEach((fn) => fn())
  })
}

export function registerServiceWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !platform.inApp) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
  }
}

function useInstallState() {
  const [, force] = useState(0)
  useEffect(() => {
    const fn = () => force((n) => n + 1)
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])
  return { canPrompt: !!deferredPrompt, installed: standalone() || platform.inApp }
}

function IosSteps() {
  return (
    <div className="space-y-4 text-sm text-slate-600">
      {!platform.iosSafari && platform.ios && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-800">Откройте этот сайт в <b>Safari</b>: установка на iPhone работает только из него.</p>
      )}
      <ol className="space-y-3">
        <li className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">1</span>
          <span>
            Нажмите <b>«Поделиться»</b> <Share className="mx-0.5 inline size-4 -translate-y-0.5 text-brand-600" /> внизу экрана (на iPad — вверху)
          </span>
        </li>
        <li className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">2</span>
          <span>
            Выберите <b>«На экран „Домой“»</b> <PlusSquare className="mx-0.5 inline size-4 -translate-y-0.5 text-brand-600" />
          </span>
        </li>
        <li className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">3</span>
          <span>
            Нажмите <b>«Добавить»</b> — на экране появится иконка GrandFit, приложение откроется на весь экран
          </span>
        </li>
      </ol>
    </div>
  )
}

const AppleLogo = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M16.37 12.6c-.02-2.2 1.8-3.27 1.88-3.32-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.21 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.15.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.35-3.53zM14.2 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.58-2.57 1.32-.56.65-1.06 1.69-.92 2.69.98.08 1.98-.5 2.58-1.23z" />
  </svg>
)
const AndroidLogo = (p) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M17.6 9.48l1.84-3.18a.38.38 0 00-.66-.38l-1.87 3.23a11.4 11.4 0 00-9.82 0L5.22 5.92a.38.38 0 00-.66.38L6.4 9.48C3.27 11.2 1.1 14.4.82 18h22.36c-.28-3.6-2.45-6.8-5.58-8.52zM7 15.25a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5zm10 0a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5z" />
  </svg>
)

/**
 * "Install the app" buttons. Shows only what fits the device:
 * Android → APK download, iPhone → Safari steps, computer → browser install (+ both phone options).
 * Hidden inside the Android app and in the already installed web app.
 */
export function InstallApp({ tone = 'light', className, compact = false }) {
  const { canPrompt, installed } = useInstallState()
  const [iosOpen, setIosOpen] = useState(false)
  if (installed) return null

  const desktop = !platform.ios && !platform.android
  const dark = tone === 'dark'
  const btn = clsx(
    'inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-xl font-semibold transition active:scale-[0.98]',
    compact ? 'px-3.5 py-2 text-[13px]' : 'px-5 py-3 text-sm',
    dark ? 'bg-white text-night-950 hover:bg-slate-100' : 'bg-night-950 text-white hover:bg-night-900',
  )
  const ghost = clsx(
    'inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border font-semibold transition active:scale-[0.98]',
    compact ? 'px-3.5 py-2 text-[13px]' : 'px-5 py-3 text-sm',
    dark ? 'border-white/20 text-white hover:border-white/50 hover:bg-white/[0.04]' : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300',
  )
  const label = (top, main) =>
    compact ? (
      main
    ) : (
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[10px] font-medium tracking-wide uppercase opacity-60">{top}</span>
        <span>{main}</span>
      </span>
    )

  const install = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    await deferredPrompt.userChoice.catch(() => null)
    deferredPrompt = null
    listeners.forEach((fn) => fn())
  }

  return (
    <>
      <div className={clsx('flex flex-wrap items-center justify-center gap-2.5', className)}>
        {(platform.android || desktop) && (
          <a href={ANDROID_APK_URL} className={platform.android ? btn : ghost} download>
            <AndroidLogo className="size-5 text-[#3DDC84]" />
            {label('Скачать для', 'Android')}
          </a>
        )}
        {(platform.ios || desktop) && (
          <button type="button" onClick={() => setIosOpen(true)} className={platform.ios ? btn : ghost}>
            <AppleLogo className="size-5" />
            {label('Установить на', 'iPhone')}
          </button>
        )}
        {desktop && canPrompt && (
          <button type="button" onClick={install} className={btn}>
            <Monitor className="size-5" />
            {label('Установить на', 'компьютер')}
          </button>
        )}
        {platform.android && canPrompt && !compact && (
          <button type="button" onClick={install} className={ghost}>
            <Download className="size-4" /> Без скачивания
          </button>
        )}
      </div>
      <Modal open={iosOpen} onClose={() => setIosOpen(false)} title="GrandFit на iPhone" description="Установка занимает 10 секунд и не требует App Store" size="sm">
        <IosSteps />
      </Modal>
    </>
  )
}
