import { PushSwitch } from '@/pwa/push'
import clsx from 'clsx'
import { Bell, CheckCheck, LogOut, Menu, MessagesSquare, Search, Undo2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { AssistantLauncher, AssistantPanel } from '@/assistant/AssistantPanel'
import { CommandPalette } from '@/components/CommandPalette'
import { EmailVerifyBanner } from '@/components/EmailVerifyBanner'
import { Onboarding } from '@/components/Onboarding'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { PrefsMenu, ThemeToggle } from '@/components/PrefsControls'
import { RoleBadge } from '@/components/RoleBadge'
import { EASE_OUT, PageTransition, SPRING } from '@/components/motion'
import { Avatar, Spinner } from '@/components/ui'
import { ROLES } from '@/lib/constants'
import { fromNow } from '@/lib/format'
import { useApplyTheme, usePrefs } from '@/prefs/PrefsProvider'
import { useRealtime } from '@/realtime/RealtimeProvider'
import { Logo, LogoMark } from './Logo'
import { navFor } from './nav'
import { InstallApp } from '@/pwa/install'

function Sidebar({ open, onClose }) {
  const auth = useAuth()
  const rt = useRealtime()
  const { simple } = usePrefs()
  const sections = navFor(auth, { simple }).map((s) => ({ ...s, items: s.items.filter((i) => !(auth.isSuper && i.to === '/chat')) }))
  const navigate = useNavigate()
  const { data: apps } = useApi('coach-applications', auth.isAdmin && !auth.isSuper ? '/coach-applications/pending-count' : null, null, { refetchInterval: 60_000 })
  const { data: clubApps } = useApi('club-applications', auth.isSuper ? '/platform/club-applications/pending-count' : null, null, { refetchInterval: 60_000 })
  const { data: shop } = useApi('shop-summary', auth.isAdmin ? '/shop/summary' : null, null, { refetchInterval: 60_000 })
  const badges = { unread: rt.unread, applications: apps?.count || 0, clubApplications: clubApps?.count || 0, shopPending: shop?.pending || 0 }

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[44] bg-slate-950/50 backdrop-blur-sm lg:hidden"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
        )}
      </AnimatePresence>
      <aside
        className={clsx(
          'theme-fixed fixed inset-y-0 left-0 z-[45] flex w-[264px] flex-col overflow-hidden border-r border-white/[0.04] bg-night-950 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <motion.div
          className="pointer-events-none absolute -top-28 -left-24 size-72 rounded-full bg-brand-600/15 blur-3xl"
          animate={{ x: [0, 30, 0], y: [0, 20, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="pointer-events-none absolute -right-24 -bottom-32 size-72 rounded-full bg-gold-500/10 blur-3xl"
          animate={{ x: [0, -20, 0], y: [0, -30, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        />
        <div className="relative flex h-16 items-center justify-between px-5">
          <Logo dark />
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 lg:hidden">
            <X className="size-5" />
          </button>
        </div>

        {auth.user?.club && !auth.isHome && (
          <div className="relative mx-4 mb-2 rounded-xl border border-white/5 bg-white/[0.03] px-3.5 py-2.5">
            <p className="text-[11px] font-medium tracking-wider text-slate-500 uppercase">Клуб</p>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-white">{auth.user.club.name}</p>
              <span
                title={rt.status === 'open' ? 'Онлайн' : 'Переподключение…'}
                className={clsx('size-2 shrink-0 rounded-full', rt.status === 'open' ? 'bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400' : 'animate-pulse bg-amber-400')}
              />
            </div>
          </div>
        )}
        {auth.isSuper && auth.actingClubId && (
          <button
            onClick={() => {
              auth.actAsClub(null)
              navigate('/platform/clubs')
            }}
            className="relative mx-4 mb-2 flex cursor-pointer items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3.5 py-2.5 text-left text-xs font-medium text-amber-300 hover:bg-amber-400/15"
          >
            <Undo2 className="size-4" /> Режим клуба #{auth.actingClubId} — выйти
          </button>
        )}

        <nav className="relative flex-1 space-y-5 overflow-y-auto px-3 py-3">
          {sections.map((s, si) => (
            <motion.div
              key={s.section}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.05 * si, duration: 0.4, ease: EASE_OUT }}
            >
              <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{s.section}</p>
              <div className="space-y-0.5">
                {s.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.hint}
                    end={item.to === '/' || item.to === '/platform'}
                    onClick={onClose}
                    className={({ isActive }) =>
                      clsx(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors duration-200',
                        isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span
                            layoutId="nav-active"
                            transition={SPRING}
                            className="absolute inset-0 rounded-xl bg-gradient-to-r from-white/[0.09] to-white/[0.02] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]"
                          >
                            <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-gold-200 to-gold-500 shadow-[0_0_10px_rgba(229,191,95,0.6)]" />
                          </motion.span>
                        )}
                        {!isActive && <span className="absolute inset-0 rounded-xl bg-white/0 transition-colors group-hover:bg-white/[0.04]" />}
                        <item.icon
                          className={clsx('relative size-[18px] transition-all duration-200 group-hover:scale-110', isActive ? 'text-gold-300' : 'text-slate-500 group-hover:text-slate-300')}
                          strokeWidth={2}
                        />
                        <span className="relative min-w-0">
                          <span className="block truncate">{item.label}</span>
                          {simple && item.hint && <span className="block truncate text-[11px] font-normal text-slate-500">{item.hint}</span>}
                        </span>
                        {item.badge && badges[item.badge] > 0 && (
                          <motion.span
                            key={badges[item.badge]}
                            initial={{ scale: 0.4 }}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 600, damping: 15 }}
                            className="relative ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white"
                          >
                            {badges[item.badge] > 99 ? '99+' : badges[item.badge]}
                          </motion.span>
                        )}
                        {item.tag && (
                          <span className="relative ml-auto rounded-md bg-gradient-to-r from-gold-300 to-gold-500 px-1.5 py-px text-[10px] font-extrabold tracking-wide text-night-950">
                            {item.tag}
                          </span>
                        )}
                        {isActive && !item.tag && !(item.badge && badges[item.badge] > 0) && (
                          <span className="relative ml-auto" />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </motion.div>
          ))}
        </nav>

        <div className="relative space-y-2 border-t border-white/5 p-3">
          <InstallApp tone="dark" compact className="justify-start [&>*]:flex-1" />
          <RoleBadge />
          <div className="flex items-center gap-1 rounded-xl">
            <Link to="/account" onClick={onClose} title="Мой профиль" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 transition hover:bg-white/5">
              <div className="relative">
                <Avatar name={auth.user?.full_name} size="sm" />
                <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-ink-950" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{auth.user?.full_name}</p>
                <p className="truncate text-xs text-slate-500">
                  {auth.user && !auth.user.email_verified ? <span className="text-amber-400">Почта не подтверждена</span> : ROLES[auth.role]}
                </p>
              </div>
            </Link>
            <button onClick={auth.logout} title="Выйти" className="cursor-pointer rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-rose-400">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

function Notifications() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const { data = [] } = useApi('notifications', '/me/notifications', null, { refetchInterval: 60_000 })
  const readAll = useApiMutation(() => api.post('/me/notifications/read-all'), { invalidate: ['notifications'] })
  const unread = data.filter((n) => !n.is_read).length

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <motion.button
        whileTap={{ scale: 0.92 }}
        onClick={() => setOpen((o) => !o)}
        className="relative cursor-pointer rounded-xl p-2.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
      >
        <motion.span animate={unread ? { rotate: [0, -14, 12, -8, 0] } : {}} transition={{ duration: 0.6, repeat: unread ? Infinity : 0, repeatDelay: 6 }} className="block">
          <Bell className="size-5" />
        </motion.span>
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 z-30 mt-2 w-[380px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="font-semibold text-slate-900">Уведомления</p>
              {unread > 0 && (
                <button onClick={() => readAll.mutate()} className="flex cursor-pointer items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700">
                  <CheckCheck className="size-3.5" /> Прочитать все
                </button>
              )}
            </div>
            <PushSwitch />
            <div className="max-h-[420px] overflow-y-auto">
              {data.length === 0 && <p className="px-4 py-10 text-center text-sm text-slate-400">Нет уведомлений</p>}
              {data.map((n, i) => (
                <motion.div
                  key={n.id}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i, 8) * 0.03 }}
                  className={clsx('border-b border-slate-50 px-4 py-3 transition-colors hover:bg-slate-50', !n.is_read && 'bg-brand-50/40')}
                >
                  <div className="flex items-start gap-2">
                    {!n.is_read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" />}
                    <div>
                      <p className="text-sm font-medium text-slate-800">{n.title}</p>
                      {n.body && <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-slate-400">{fromNow(n.created_at)}</p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
            <Link to="/account#notifications" onClick={() => setOpen(false)} className="block border-t border-slate-100 px-4 py-2.5 text-center text-xs font-medium text-brand-600 hover:bg-slate-50">
              Настроить уведомления
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Freezes the route element of the leaving page so the exit animation shows the OLD screen. */
function FrozenOutlet() {
  const outlet = useOutlet()
  const [frozen] = useState(outlet)
  return frozen
}

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const [assistant, setAssistant] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { isSuper } = useAuth()
  const rt = useRealtime()
  useApplyTheme()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setAssistant((a) => !a)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // top-level section decides the transition key (tabs inside a page don't re-animate the page)
  const pageKey = location.pathname.split('/').slice(0, 3).join('/')

  return (
    <div className="min-h-screen">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-slate-200/70 bg-white/80 px-2 backdrop-blur-xl sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
          <button onClick={() => setOpen(true)} aria-label="Меню" className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 lg:hidden">
            <Menu className="size-5" />
          </button>
          <Link to="/" aria-label="GrandFit" className="flex items-center gap-2 sm:hidden">
            <LogoMark className="size-8" />
            <span className="font-display text-[17px] font-extrabold tracking-tight text-slate-900">GrandFit</span>
          </Link>
          {/* desktop: search field; phone: icon (frees space so nothing overflows the screen) */}
          <button
            onClick={() => setPalette(true)}
            className="group hidden h-10 w-full max-w-sm cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 text-sm text-slate-400 transition hover:border-slate-300 hover:bg-white sm:flex"
          >
            <Search className="size-4 transition group-hover:text-brand-500" />
            <span className="flex-1 text-left">Поиск и переход…</span>
            <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[11px] text-slate-400">Ctrl K</kbd>
          </button>
          <div className="min-w-0 flex-1" />
          <button onClick={() => setPalette(true)} aria-label="Поиск" className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 sm:hidden">
            <Search className="size-5" />
          </button>
          {!isSuper && (
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => navigate('/chat')}
              aria-label="Сообщения"
              className="relative flex size-10 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <MessagesSquare className="size-5" />
              {rt.unread > 0 && (
                <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white ring-2 ring-white">
                  {rt.unread > 9 ? '9+' : rt.unread}
                </span>
              )}
            </motion.button>
          )}
          <div className="hidden items-center gap-1 sm:flex">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
          <PrefsMenu />
          <Notifications />
        </header>
        <main className="mx-auto max-w-[1440px] overflow-x-clip px-4 pt-5 pb-24 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
          <EmailVerifyBanner />
          <AnimatePresence mode="wait" initial={false}>
            <PageTransition key={pageKey}>
              <Suspense fallback={<Spinner />}>
                <FrozenOutlet />
              </Suspense>
            </PageTransition>
          </AnimatePresence>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Onboarding />
      {!isSuper && !assistant && <AssistantLauncher onOpen={() => setAssistant(true)} />}
      {!isSuper && <AssistantPanel open={assistant} onClose={() => setAssistant(false)} />}
    </div>
  )
}
