import clsx from 'clsx'
import { Download, Monitor, PlusSquare } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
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

// Which iOS browser we are in decides where its "Share" button sits
const iosBrowser = !platform.ios ? null : platform.iosSafari ? 'safari' : /CriOS/i.test(ua) ? 'chrome' : 'other'
const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && platform.ios)

const ShareGlyph = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" />
    <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" />
  </svg>
)

function Pulse({ children }) {
  return (
    <span className="relative inline-flex">
      <span className="absolute inset-0 animate-ping rounded-xl bg-[#0a84ff]/35" />
      <span className="relative inline-flex items-center justify-center rounded-xl bg-[#0a84ff] text-white shadow-lg shadow-[#0a84ff]/30">{children}</span>
    </span>
  )
}

function Step({ n, title, children }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
      <p className="mb-3 flex items-center gap-2.5 text-[15px] font-semibold text-slate-900">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-night-950 text-xs font-bold text-white">{n}</span>
        {title}
      </p>
      {children}
    </div>
  )
}

/** Three picture steps that look like what the person sees in Safari / Chrome */
function IosSteps() {
  const [copied, setCopied] = useState(false)
  if (iosBrowser === 'other') {
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(window.location.origin)
        setCopied(true)
      } catch {
        /* clipboard blocked: the address is shown below anyway */
      }
    }
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-[#0a84ff]/10 text-[#0a84ff]">
          <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="9.5" />
            <path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z" fill="currentColor" />
          </svg>
        </div>
        <p className="text-[15px] leading-relaxed text-slate-700">
          Этот браузер не умеет устанавливать приложения.
          <br />
          Откройте сайт в <b>Safari</b> и нажмите кнопку ещё раз.
        </p>
        <button type="button" onClick={copy} className="w-full cursor-pointer rounded-xl bg-night-950 py-3 text-sm font-semibold text-white active:scale-[0.98]">
          {copied ? '✓ Ссылка скопирована — вставьте её в Safari' : 'Скопировать ссылку'}
        </button>
        <p className="text-xs text-slate-400">{window.location.host}</p>
      </div>
    )
  }
  const chrome = iosBrowser === 'chrome'
  return (
    <div className="space-y-3">
      <Step n={1} title={chrome ? 'Нажмите «Поделиться» вверху справа' : isIpad ? 'Нажмите «Поделиться» вверху' : 'Нажмите «Поделиться» внизу экрана'}>
        {/* mock browser toolbar */}
        <div className="flex items-center justify-between rounded-xl bg-white px-4 py-2.5 text-slate-400 shadow-sm ring-1 ring-slate-200">
          {chrome ? (
            <>
              <span className="flex-1 truncate rounded-lg bg-slate-100 px-3 py-1.5 text-left text-xs text-slate-500">{window.location.host}</span>
              <span className="ml-3">
                <Pulse>
                  <ShareGlyph className="m-1.5 size-5" />
                </Pulse>
              </span>
            </>
          ) : (
            <>
              <span className="text-xl leading-none">‹</span>
              <span className="text-xl leading-none">›</span>
              <Pulse>
                <ShareGlyph className="m-1.5 size-5" />
              </Pulse>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z" />
                <path d="M12 6v13.5" />
              </svg>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="7" y="7" width="13" height="13" rx="2" />
                <path d="M4 16V5a1 1 0 0 1 1-1h11" />
              </svg>
            </>
          )}
        </div>
        {!chrome && (
          <p className="mt-2 text-xs leading-snug text-slate-500">
            Нет такой кнопки? Нажмите <b className="text-slate-700">«⋯»</b> рядом с адресом сайта, затем «Поделиться».
          </p>
        )}
      </Step>

      <Step n={2} title="Выберите «На экран „Домой“»">
        <div className="overflow-hidden rounded-xl bg-white text-sm shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-slate-400">
            Скопировать <span className="text-base leading-none">⧉</span>
          </div>
          <div className="flex items-center justify-between bg-[#0a84ff]/10 px-4 py-3 font-semibold text-[#0a84ff]">
            На экран «Домой» <PlusSquare className="size-5" />
          </div>
        </div>
        <p className="mt-2 text-xs leading-snug text-slate-500">Если не видно — пролистайте список вниз.</p>
      </Step>

      <Step n={3} title="Нажмите «Добавить» — готово!">
        <div className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-200">
          <img src="/icons/apple-touch-icon.png" alt="" className="size-11 rounded-[11px]" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">GrandFit</p>
            <p className="text-xs text-slate-500">Иконка появится на экране телефона</p>
          </div>
          <span className="rounded-lg bg-[#0a84ff] px-3 py-1.5 text-sm font-semibold text-white">Добавить</span>
        </div>
      </Step>
    </div>
  )
}

/** After "Понятно": a bouncing pointer at the real browser button, so nobody has to search for it */
function ShareHint({ onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 12000)
    return () => clearTimeout(t)
  }, [onClose])
  const top = iosBrowser === 'chrome' || isIpad
  const arrow = (
    <svg viewBox="0 0 24 24" className={clsx('size-14 animate-bounce text-white drop-shadow-xl', top && 'rotate-180')} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v15M5.5 12.5 12 19l6.5-6.5" />
    </svg>
  )
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Закрыть подсказку"
      className={clsx('fixed inset-0 z-[70] flex cursor-pointer flex-col bg-slate-950/70 px-6 backdrop-blur-[2px]', top ? 'items-end justify-start pt-1' : 'items-center justify-end')}
      style={top ? undefined : { paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 4px)' }}
    >
      {top && <span className="mr-1">{arrow}</span>}
      <span className={clsx('flex max-w-xs flex-col items-center gap-2 rounded-3xl bg-white px-6 py-5 text-center shadow-2xl', top ? 'mt-1' : 'mb-2')}>
        <span className="flex size-12 items-center justify-center rounded-2xl bg-[#0a84ff] text-white">
          <ShareGlyph className="size-7" />
        </span>
        <span className="text-[17px] font-bold text-slate-900">Нажмите эту кнопку {top ? 'вверху' : 'внизу'}</span>
        <span className="text-sm leading-snug text-slate-500">Затем «На экран „Домой“» → «Добавить»</span>
      </span>
      {!top && arrow}
    </button>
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
  const [hint, setHint] = useState(false)
  const closeHint = useCallback(() => setHint(false), [])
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
      <Modal
        open={iosOpen}
        onClose={() => setIosOpen(false)}
        title="Установите GrandFit"
        description="3 касания — и приложение у вас на экране. Бесплатно."
        size="sm"
        footer={
          iosBrowser !== 'other' && (
            <button
              type="button"
              onClick={() => {
                setIosOpen(false)
                if (platform.ios) setHint(true)
              }}
              className="w-full cursor-pointer rounded-xl bg-night-950 py-3 text-sm font-semibold text-white active:scale-[0.98]"
            >
              {platform.ios ? 'Понятно, показать где' : 'Понятно'}
            </button>
          )
        }
      >
        <IosSteps />
      </Modal>
      {hint && <ShareHint onClose={closeHint} />}
    </>
  )
}
