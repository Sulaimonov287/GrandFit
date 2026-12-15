import '@fontsource-variable/plus-jakarta-sans'

import clsx from 'clsx'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  Check,
  ChevronDown,
  CreditCard,
  Dumbbell,
  Flame,
  House,
  LayoutGrid,
  Menu,
  MessagesSquare,
  QrCode,
  ShieldCheck,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  UserRound,
  Users,
  Volleyball,
  Waves,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useMotionTemplate, useMotionValue, useScroll, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useApi } from '@/api/hooks'
import { LogoMark } from '@/components/layout/Logo'
import { AnimatedNumber, EASE_OUT } from '@/components/motion'
import { fmtTime, humanDay } from '@/lib/format'
import { SHOW_DEMO } from '@/lib/constants'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { InstallApp } from '@/pwa/install'

const SPORT_ICON = { combat: Swords, team: Volleyball, cyclic: Waves, fitness: Dumbbell, other: Activity }
const SPORT_LABEL = { combat: 'Единоборства', team: 'Командные', cyclic: 'Циклические', fitness: 'Фитнес', other: 'Другое' }
const NAV = [
  ['/clubs', 'Клубы'],
  ['/trainers', 'Тренеры'],
  ['/market', 'Маркетплейс'],
  ['#disciplines', 'Дисциплины'],
  ['#features', 'Возможности'],
  ['#pricing', 'Тарифы'],
]

/** Reveal-on-scroll wrapper */
function Reveal({ children, className, delay = 0, y = 24, as = 'div' }) {
  const Comp = motion[as]
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.7, delay, ease: EASE_OUT }}
    >
      {children}
    </Comp>
  )
}

function SectionTitle({ eyebrow, title, accent, text, dark = true, center = false, action }) {
  return (
    <div className={clsx('mb-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', center && 'items-center text-center sm:flex-col sm:items-center')}>
      <Reveal className={center ? 'w-full text-center' : undefined}>
        <p className={clsx('eyebrow mb-3', dark ? 'text-gold-400' : 'text-brand-600')}>{eyebrow}</p>
        <h2 className={clsx('font-display text-3xl tracking-tight sm:text-[42px] sm:leading-[1.1]', dark ? 'font-light text-white' : 'font-bold text-slate-900')}>
          {title} {accent && <span className={dark ? 'text-gold font-semibold' : 'text-brand-600'}>{accent}</span>}
        </h2>
        {text && <p className={clsx('mt-4 max-w-2xl text-[15px] leading-relaxed', dark ? 'text-slate-400' : 'text-slate-500', center && 'mx-auto')}>{text}</p>}
      </Reveal>
      {action}
    </div>
  )
}

// ------------------------------------------------------------------ navbar
function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <motion.header
      initial={{ y: -30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: EASE_OUT }}
      className={clsx(
        'fixed inset-x-0 top-0 z-50 transition-all duration-500',
        scrolled ? 'border-b border-white/[0.06] bg-night-950/95 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.6)] backdrop-blur-xl' : 'bg-transparent',
      )}
    >
      <div className="mx-auto flex h-[72px] max-w-7xl items-center gap-8 px-5 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <LogoMark className="size-9" inverted />
          <span className="font-display text-[20px] leading-none font-extrabold tracking-[-0.035em] text-white">GrandFit</span>
        </Link>
        <nav className="ml-auto hidden items-center gap-8 lg:flex">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="group relative text-[11.5px] font-semibold tracking-[0.18em] text-slate-400 uppercase transition-colors hover:text-white">
              {label}
              <span className="absolute -bottom-1.5 left-0 h-px w-0 bg-gradient-to-r from-gold-300 to-gold-500 transition-all duration-300 group-hover:w-full" />
            </a>
          ))}
        </nav>
        <div className="ml-auto lg:ml-0">
          <LanguageSwitcher variant="dark" />
        </div>
        <div className="hidden h-6 w-px bg-white/10 lg:block" />
        <div className="hidden items-center gap-3 sm:flex">
          <Link to="/login" className="text-[12px] font-semibold tracking-[0.16em] text-slate-300 uppercase transition hover:text-white">
            Войти
          </Link>
          <Link
            to="/register"
            className="group relative inline-flex items-center gap-2 overflow-hidden border border-gold-400/40 bg-white/[0.03] px-5 py-2.5 text-[11.5px] font-bold tracking-[0.18em] text-white uppercase transition hover:border-gold-300"
          >
            <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-gold-300/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            <Sparkles className="size-3.5 text-gold-300" /> Начать
          </Link>
        </div>
        <button
          onClick={() => setOpen(true)}
          aria-label="Открыть меню"
          aria-expanded={open}
          className="ml-auto flex size-11 cursor-pointer items-center justify-center rounded-xl text-white transition active:scale-95 sm:ml-3 lg:hidden"
        >
          <Menu className="size-6" />
        </button>
      </div>
      <MobileMenu open={open} onClose={() => setOpen(false)} />
    </motion.header>
  )
}

/**
 * Full-screen phone menu. Rendered into <body> through a portal: the header has a transform
 * (entrance animation) and backdrop-filter, and either one would trap a `position: fixed` child
 * inside the 72px header — the menu then floated, transparent, over the page.
 */
function MobileMenu({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden' // the page under the menu must not scroll
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Меню"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          className="fixed inset-0 z-[100] flex flex-col bg-night-950 text-white lg:hidden"
        >
          <div className="pointer-events-none absolute -top-32 -right-24 size-80 rounded-full bg-brand-600/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 -left-24 size-96 rounded-full bg-gold-500/10 blur-3xl" />

          <div className="relative flex h-[72px] shrink-0 items-center justify-between border-b border-white/[0.06] px-5">
            <Link to="/" onClick={onClose} className="flex items-center gap-2.5">
              <LogoMark className="size-9" inverted />
              <span className="font-display text-[20px] leading-none font-extrabold tracking-[-0.035em]">GrandFit</span>
            </Link>
            <button onClick={onClose} aria-label="Закрыть меню" className="flex size-11 cursor-pointer items-center justify-center rounded-xl bg-white/[0.06] transition active:scale-95">
              <X className="size-6" />
            </button>
          </div>

          <nav className="relative flex-1 overflow-y-auto px-5 py-4">
            {NAV.map(([href, label], i) => (
              <motion.a
                key={href}
                href={href}
                onClick={onClose}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.04 + i * 0.04, duration: 0.3, ease: EASE_OUT }}
                className="group flex items-center justify-between border-b border-white/[0.06] py-4"
              >
                <span className="font-display text-[22px] font-medium tracking-tight text-white/90 group-active:text-gold-300">{label}</span>
                <ArrowUpRight className="size-5 text-white/30 group-active:text-gold-300" />
              </motion.a>
            ))}
            <div className="mt-6">
              <LanguageSwitcher variant="dark" align="left" />
            </div>
          </nav>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.3, ease: EASE_OUT }}
            className="relative grid shrink-0 grid-cols-2 gap-3 border-t border-white/[0.06] px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <Link to="/login" onClick={onClose} className="flex h-12 items-center justify-center border border-white/15 text-[12px] font-bold tracking-[0.18em] uppercase">
              Войти
            </Link>
            <Link to="/register" onClick={onClose} className="flex h-12 items-center justify-center gap-2 bg-white text-[12px] font-bold tracking-[0.18em] text-night-950 uppercase">
              <Sparkles className="size-3.5" /> Начать
            </Link>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ------------------------------------------------------------------ hero
function GoldArc() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none">
      <defs>
        <linearGradient id="arc" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6e7bd" stopOpacity="0" />
          <stop offset="0.45" stopColor="#e5bf5f" stopOpacity="0.9" />
          <stop offset="1" stopColor="#cfa13f" stopOpacity="0" />
        </linearGradient>
        <filter id="glow">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <motion.path
        d="M 1180 -40 C 1240 260, 1120 560, 640 980"
        stroke="url(#arc)"
        strokeWidth="2"
        filter="url(#glow)"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 2.4, delay: 0.4, ease: EASE_OUT }}
      />
      <motion.path
        d="M -60 640 C 260 520, 520 700, 860 980"
        stroke="url(#arc)"
        strokeWidth="1"
        strokeOpacity="0.5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 3, delay: 0.9, ease: EASE_OUT }}
      />
    </svg>
  )
}

function Hero({ stats }) {
  const navigate = useNavigate()
  const ref = useRef(null)
  const mx = useMotionValue(720)
  const my = useMotionValue(300)
  const sx = useSpring(mx, { stiffness: 60, damping: 20 })
  const sy = useSpring(my, { stiffness: 60, damping: 20 })
  const glow = useMotionTemplate`radial-gradient(520px circle at ${sx}px ${sy}px, rgba(229,191,95,0.10), transparent 70%)`
  const { scrollY } = useScroll()
  // Parallax only on large screens with a mouse: on phones the drifting, fading block slid under the
  // stat cards (their backdrop blur cut it off). The shift stays below the block's bottom padding.
  const [parallax] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px) and (hover: hover) and (prefers-reduced-motion: no-preference)').matches,
  )
  const yText = useTransform(scrollY, [0, 600], parallax ? [0, 60] : [0, 0])
  const fade = useTransform(scrollY, [0, 500], parallax ? [1, 0.45] : [1, 1])

  const words = ['Управляйте', 'клубом']
  const items = [
    ['Клубов на платформе', stats?.clubs],
    ['Активных спортсменов', stats?.athletes],
    ['Тренировок на неделе', stats?.sessions_week],
    ['Посещений за 30 дней', stats?.visits_month],
  ]

  return (
    <section
      ref={ref}
      onMouseMove={(e) => {
        const r = ref.current.getBoundingClientRect()
        mx.set(e.clientX - r.left)
        my.set(e.clientY - r.top)
      }}
      className="relative overflow-hidden bg-night-950 pt-[72px]"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(99,102,241,0.18),transparent)]" />
      <motion.div className="absolute inset-0" style={{ background: glow }} />
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage: 'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(ellipse at 50% 30%, black 20%, transparent 70%)',
        }}
      />
      <GoldArc />

      <motion.div style={{ y: yText, opacity: fade }} className="relative mx-auto max-w-7xl px-5 pt-24 pb-20 text-center sm:px-8 sm:pt-32">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="eyebrow mx-auto inline-flex items-center gap-2.5 border border-white/10 bg-white/[0.02] px-4 py-2 text-slate-300"
        >
          <motion.span className="size-1.5 rounded-full bg-gold-300" animate={{ opacity: [1, 0.25, 1] }} transition={{ duration: 2, repeat: Infinity }} />
          Платформа для спортивных клубов
        </motion.div>

        <h1 className="font-display mt-9 text-5xl leading-[1.04] tracking-tight text-white sm:text-7xl lg:text-[88px]">
          {words.map((w, i) => (
            <motion.span
              key={w}
              className="mr-[0.25em] inline-block font-extralight"
              initial={{ opacity: 0, y: 40, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.9, delay: 0.15 + i * 0.1, ease: EASE_OUT }}
            >
              {w}
            </motion.span>
          ))}
          <br />
          <motion.span
            className="text-gold inline-block font-bold"
            initial={{ opacity: 0, y: 40, filter: 'blur(10px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.9, delay: 0.4, ease: EASE_OUT }}
          >
            как чемпион
          </motion.span>
        </h1>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.7 }}
          className="mx-auto mt-7 max-w-2xl text-base leading-relaxed font-light text-slate-400 sm:text-lg"
        >
          Бокс, футбол, плавание, йога или баскетбол — расписание, абонементы, QR-посещаемость, финансы, чат с тренером
          и личный план спортсмена в одной системе.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.85, ease: EASE_OUT }}
          className="mt-10 flex flex-wrap items-center justify-center gap-4"
        >
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => navigate('/register?mode=club')}
            className="group inline-flex cursor-pointer items-center gap-2 bg-white px-8 py-4 text-[12px] font-bold tracking-[0.2em] text-night-950 uppercase shadow-[0_0_40px_-8px_rgba(255,255,255,0.5)]"
          >
            Открыть клуб <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </motion.button>
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => navigate('/login')}
            className="inline-flex cursor-pointer items-center gap-2 border border-white/20 px-8 py-4 text-[12px] font-bold tracking-[0.2em] text-white uppercase transition hover:border-white/50 hover:bg-white/[0.04]"
          >
            {SHOW_DEMO ? 'Демо-доступ' : 'Войти'}
          </motion.button>
          <Link to="/register?mode=home" className="basis-full text-center text-sm text-slate-400 transition hover:text-white">
            Тренируетесь сами, дома? <span className="font-semibold text-gold-300 underline-offset-4 hover:underline">Создайте аккаунт — AI-тренер составит план →</span>
          </Link>
          <InstallApp tone="dark" className="mt-2 basis-full" />
        </motion.div>
      </motion.div>

      <div className="relative mx-auto grid max-w-7xl grid-cols-2 gap-3 px-5 pb-24 sm:px-8 lg:grid-cols-4 lg:gap-4">
        {items.map(([label, value], i) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 1 + i * 0.08, ease: EASE_OUT }}
            whileHover={{ y: -4, borderColor: 'rgba(229,191,95,0.35)' }}
            className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-white/[0.01] px-5 py-7 text-center backdrop-blur"
          >
            <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-gold-300/50 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
            <p className="font-display text-4xl font-extralight text-white tabular-nums sm:text-5xl">
              {value == null ? '—' : <AnimatedNumber value={value} duration={1.8} />}
            </p>
            <p className="eyebrow mt-3 text-slate-500">{label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  )
}

function Marquee() {
  const sports = ['Бокс', 'Футбол', 'Плавание', 'Баскетбол', 'Йога', 'Фитнес', 'Борьба', 'Волейбол', 'Карате', 'Теннис', 'Бег', 'Кроссфит']
  return (
    <div className="relative overflow-hidden border-y border-white/[0.06] bg-night-900 py-5">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-32 bg-gradient-to-r from-night-900 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-32 bg-gradient-to-l from-night-900 to-transparent" />
      <div className="flex w-max animate-marquee gap-12 hover:[animation-play-state:paused]">
        {[...sports, ...sports].map((s, i) => (
          <span key={i} className="flex items-center gap-12 font-display text-xl font-light tracking-[0.08em] text-slate-500 uppercase">
            {s}
            <span className="size-1.5 rotate-45 bg-gold-400/60" />
          </span>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ dark data sections
function Disciplines({ items }) {
  return (
    <section id="disciplines" className="relative bg-night-950 py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionTitle eyebrow="Дисциплины" title="Любой вид спорта —" accent="одна система" text="Шаблоны статистики подстраиваются под тип спорта: победы и раунды, голы и передачи, дистанция и темп, рабочие веса." />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((d, i) => {
            const Icon = SPORT_ICON[d.sport_type] || Activity
            return (
              <Reveal key={d.name} delay={i * 0.06}>
                <motion.div
                  whileHover={{ y: -6 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className="group relative h-full overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-br from-night-800 to-night-900 p-7"
                >
                  <div
                    className="absolute -top-24 -right-24 size-56 rounded-full opacity-0 blur-3xl transition-opacity duration-700 group-hover:opacity-100"
                    style={{ background: `${d.color}40` }}
                  />
                  <Icon className="absolute -right-4 -bottom-4 size-32 text-white/[0.03] transition-all duration-700 group-hover:scale-110 group-hover:-rotate-6 group-hover:text-white/[0.06]" strokeWidth={1} />
                  <div className="relative flex items-center justify-between">
                    <span className="eyebrow font-mono text-slate-500">{String(i + 1).padStart(2, '0')} · {SPORT_LABEL[d.sport_type]}</span>
                    <span className="size-2 rounded-full" style={{ background: d.color, boxShadow: `0 0 12px ${d.color}` }} />
                  </div>
                  <h3 className="font-display relative mt-6 text-2xl font-semibold tracking-wide text-white uppercase">{d.name}</h3>
                  <p className="relative mt-2 min-h-10 text-sm text-slate-400">{d.description || 'Группы по уровню и возрасту, индивидуальные программы'}</p>
                  <div className="relative mt-6 flex items-end justify-between border-t border-white/[0.06] pt-5">
                    <div className="flex gap-6">
                      <div>
                        <p className="font-display text-2xl font-light text-white tabular-nums">{d.athletes}</p>
                        <p className="text-[11px] tracking-wider text-slate-500 uppercase">спортсменов</p>
                      </div>
                      <div>
                        <p className="font-display text-2xl font-light text-white tabular-nums">{d.sessions_week}</p>
                        <p className="text-[11px] tracking-wider text-slate-500 uppercase">трен. / нед</p>
                      </div>
                    </div>
                    <ArrowUpRight className="size-5 text-slate-600 transition-all duration-300 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-gold-300" />
                  </div>
                </motion.div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Slots({ slots }) {
  const navigate = useNavigate()
  return (
    <section id="schedule" className="relative bg-night-950 pb-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionTitle
          eyebrow="Открытые тренировки"
          title="Ближайшие"
          accent="занятия"
          text="Расписание обновляется в реальном времени: свободные места, тренер и зал."
        />
        {slots.length === 0 && <p className="rounded-2xl border border-white/[0.07] p-10 text-center text-slate-500">Ближайших открытых занятий нет</p>}
        <div className="overflow-hidden rounded-2xl border border-white/[0.07]">
          {slots.map((s, i) => {
            const pct = s.capacity && s.spots_left != null ? ((s.capacity - s.spots_left) / s.capacity) * 100 : 0
            return (
              <Reveal key={s.id} delay={i * 0.05} y={12}>
                <motion.div
                  whileHover={{ backgroundColor: 'rgba(255,255,255,0.025)' }}
                  className="group grid grid-cols-1 items-center gap-4 border-b border-white/[0.06] bg-night-900/40 px-6 py-5 last:border-0 sm:grid-cols-[120px_1fr_200px_auto]"
                >
                  <div className="flex items-center gap-3 sm:block">
                    <p className="font-display text-2xl font-light text-white tabular-nums">{fmtTime(s.start_at)}</p>
                    <p className="text-xs text-slate-500 capitalize">{humanDay(s.start_at)} · до {fmtTime(s.end_at)}</p>
                  </div>
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: s.color, boxShadow: `0 0 14px ${s.color}80` }} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{s.title}</p>
                      <p className="truncate text-sm text-slate-500">
                        {s.direction} · {s.club}
                        {s.coach ? ` · ${s.coach}` : ''}
                      </p>
                    </div>
                  </div>
                  <div>
                    {s.spots_left != null ? (
                      <>
                        <div className="mb-1.5 flex justify-between text-xs">
                          <span className="text-slate-500">Свободно</span>
                          <span className={clsx('font-semibold tabular-nums', s.spots_left <= 3 ? 'text-gold-300' : 'text-slate-300')}>
                            {s.spots_left} из {s.capacity}
                          </span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300"
                            initial={{ width: 0 }}
                            whileInView={{ width: `${pct}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 1, ease: EASE_OUT }}
                          />
                        </div>
                      </>
                    ) : (
                      <span className="text-sm text-slate-500">Без лимита</span>
                    )}
                  </div>
                  <button
                    onClick={() => navigate(`/c/${s.club_slug}#trial`)}
                    className="justify-self-start border border-white/15 px-5 py-2.5 text-[11px] font-bold tracking-[0.18em] text-white uppercase transition group-hover:border-gold-300/60 group-hover:text-gold-200 sm:justify-self-end"
                  >
                    Записаться
                  </button>
                </motion.div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

const RANK_STYLE = [
  { ring: 'from-gold-200 via-gold-400 to-gold-600', glow: 'rgba(229,191,95,0.25)', tint: 'from-[#2a2213]' },
  { ring: 'from-slate-100 via-slate-300 to-slate-500', glow: 'rgba(203,213,225,0.15)', tint: 'from-[#161c28]' },
  { ring: 'from-orange-200 via-orange-400 to-orange-700', glow: 'rgba(251,146,60,0.18)', tint: 'from-[#2a1a14]' },
  { ring: 'from-slate-500 via-slate-600 to-slate-700', glow: 'rgba(100,116,139,0.12)', tint: 'from-[#141822]' },
]

function Leaders({ items }) {
  return (
    <section className="relative bg-night-950 pb-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionTitle eyebrow="Рейтинг посещаемости" title="Лидеры" accent="месяца" text="Самые дисциплинированные спортсмены клубов за последние 30 дней." />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {items.map((a, i) => {
            const st = RANK_STYLE[i] || RANK_STYLE[3]
            return (
              <Reveal key={a.rank} delay={i * 0.08}>
                <motion.div
                  whileHover={{ y: -8, boxShadow: `0 30px 60px -20px ${st.glow}` }}
                  transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                  className={clsx('relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b to-night-900 px-5 pt-10 pb-7 text-center', st.tint)}
                >
                  <span className="absolute top-4 right-4 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-white/80">#{a.rank}</span>
                  <div className={clsx('mx-auto size-20 rounded-full bg-gradient-to-br p-[2px]', st.ring)}>
                    <div className="font-display flex size-full items-center justify-center rounded-full bg-night-900 text-3xl font-bold text-white">{a.initial}</div>
                  </div>
                  <p className="mt-5 truncate font-semibold text-white">{a.name}</p>
                  <p className="text-xs tracking-wider text-slate-500 uppercase">{a.discipline || 'Спортсмен'}</p>
                  <div className="mx-auto mt-5 inline-flex items-baseline gap-1.5 border-t border-white/[0.07] px-4 pt-4">
                    <span className="font-display text-3xl font-light text-white tabular-nums">
                      <AnimatedNumber value={a.visits} />
                    </span>
                    <span className="text-xs text-slate-500">тренировок</span>
                  </div>
                </motion.div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ light SaaS sections
const FEATURES = [
  { icon: CalendarClock, title: 'Расписание без конфликтов', text: 'Залы, тренеры и группы на одной сетке. Система не даст занять зал дважды.' },
  { icon: CreditCard, title: 'Абонементы и оплаты', text: 'Пакеты, безлимит, семейные, заморозка, промокоды и автопродление.' },
  { icon: QrCode, title: 'QR-посещаемость', text: 'Отметка за секунду на рецепции — занятие списывается автоматически.' },
  { icon: Sun, title: 'Личный план спортсмена', text: '«Мой день»: тренировки, питание, вода, сон и самочувствие.' },
  { icon: MessagesSquare, title: 'Чат с тренером', text: 'Мгновенные сообщения, статус «в сети» и отметки о прочтении.' },
  { icon: BarChart3, title: 'Финансы и аналитика', text: 'Доходы, расходы, долги, зарплата тренеров и экспорт в Excel/PDF.' },
  { icon: Trophy, title: 'Турниры', text: 'Сетки плей-офф с посевом и круговые лиги с автоматической таблицей.' },
  { icon: ShieldCheck, title: 'Роли и доступы', text: 'Владелец, менеджер, тренер, спортсмен и родитель видят только своё.' },
]

function Features() {
  return (
    <section id="features" className="relative bg-white py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionTitle
          dark={false}
          center
          eyebrow="Одна платформа — все процессы"
          title="Всё, что нужно клубу,"
          accent="уже внутри"
          text="Вместо пяти разных таблиц и мессенджеров — единая система для администрации, тренеров, спортсменов и родителей."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 4) * 0.06}>
              <motion.div
                whileHover={{ y: -4 }}
                transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                className="group h-full rounded-2xl border border-slate-200 bg-white p-6 transition-shadow duration-300 hover:border-brand-200 hover:shadow-[0_20px_50px_-20px_rgba(79,70,229,0.25)]"
              >
                <div className="flex size-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition-all duration-300 group-hover:bg-brand-600 group-hover:text-white group-hover:shadow-lg group-hover:shadow-brand-600/30">
                  <f.icon className="size-5" />
                </div>
                <h3 className="font-display mt-5 text-[16px] font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{f.text}</p>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function MockDay() {
  const rows = [
    ['08:00', 'Утренняя йога', '#14b8a6', true],
    ['13:00', 'Обед · 650 ккал', '#f97316', true],
    ['16:00', 'Бокс Юниоры', '#ef4444', false],
    ['20:00', 'Растяжка', '#10b981', false],
  ]
  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_40px_80px_-30px_rgba(15,23,42,0.35)]">
      <div className="flex items-center justify-between">
        <p className="font-display font-semibold text-slate-900">Мой день</p>
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">62% выполнено</span>
      </div>
      <div className="mt-4 space-y-2.5">
        {rows.map(([t, title, c, done], i) => (
          <motion.div
            key={t}
            initial={{ opacity: 0, x: -16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 + i * 0.1, ease: EASE_OUT }}
            className="flex items-center gap-3 rounded-xl border p-3"
            style={{ borderColor: `${c}33`, background: `${c}0d` }}
          >
            <span className="w-11 text-sm font-bold text-slate-900 tabular-nums">{t}</span>
            <span className="h-6 w-1 rounded-full" style={{ background: c }} />
            <span className={clsx('flex-1 text-sm font-medium', done ? 'text-slate-400 line-through' : 'text-slate-800')}>{title}</span>
            <span className={clsx('flex size-5 items-center justify-center rounded-md border-2', done ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300')}>
              {done && <Check className="size-3 text-white" strokeWidth={3.5} />}
            </span>
          </motion.div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-8 gap-1.5">
        {Array.from({ length: 8 }).map((_, i) => (
          <motion.div key={i} className="relative h-8 overflow-hidden rounded-b-md rounded-t-sm border-2 border-sky-200">
            <motion.span
              className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-sky-500 to-sky-300"
              initial={{ height: 0 }}
              whileInView={{ height: i < 5 ? '100%' : 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.6 + i * 0.07, duration: 0.5 }}
            />
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function MockChat() {
  const msgs = [
    [false, 'Можно прийти на спарринг пораньше?'],
    [true, 'Да, к 17:30 — разомнёмся отдельно 💪'],
    [false, 'Спасибо! Программу посмотрел 🔥'],
  ]
  return (
    <div className="relative rounded-3xl border border-slate-200 bg-slate-50 p-5 shadow-[0_40px_80px_-30px_rgba(15,23,42,0.35)]">
      <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
        <div className="relative">
          <div className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-500 text-sm font-semibold text-white">РН</div>
          <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-slate-50" />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">Тренер по боксу</p>
          <p className="text-xs text-emerald-600">в сети</p>
        </div>
      </div>
      <div className="mt-4 space-y-2.5">
        {msgs.map(([mine, text], i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.3 + i * 0.35, ease: EASE_OUT }}
            className={clsx('flex', mine ? 'justify-start' : 'justify-end')}
          >
            <span className={clsx('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm', mine ? 'rounded-bl-md bg-white text-slate-800' : 'gradient-brand rounded-br-md text-white')}>{text}</span>
          </motion.div>
        ))}
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 1.5 }} className="flex gap-1 rounded-2xl bg-white px-4 py-3 shadow-sm" style={{ width: 64 }}>
          {[0, 1, 2].map((i) => (
            <motion.span key={i} className="size-1.5 rounded-full bg-slate-400" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
          ))}
        </motion.div>
      </div>
    </div>
  )
}

function Showcase() {
  const blocks = [
    {
      eyebrow: 'Для спортсмена',
      title: 'Личный план на каждый день',
      text: 'Тренер назначает программу и рацион — спортсмен видит их в «Моём дне» вместе с тренировками группы, учёбой и отдыхом. Отмечает выполненное, пьёт воду, следит за весом и сном.',
      points: ['Тренировки по дням недели', 'Рацион с подсчётом КБЖУ', 'Трекер воды, сна и настроения'],
      mock: <MockDay />,
    },
    {
      eyebrow: 'Связь с тренером',
      title: 'Чат в реальном времени',
      text: 'Спортсмены и родители пишут своим тренерам прямо в системе. Сообщения доставляются мгновенно через WebSocket — без сторонних мессенджеров и потерянных контактов.',
      points: ['Статус «в сети» и «печатает…»', 'Отметки о прочтении', 'Доступ только к «своим» людям'],
      mock: <MockChat />,
    },
  ]
  return (
    <section className="bg-gradient-to-b from-white to-slate-50 py-20">
      <div className="mx-auto max-w-6xl space-y-28 px-5 sm:px-8">
        {blocks.map((b, i) => (
          <div key={b.title} className={clsx('grid grid-cols-1 items-center gap-12 lg:grid-cols-2', i % 2 && 'lg:[&>*:first-child]:order-2')}>
            <Reveal>
              <p className="eyebrow text-brand-600">{b.eyebrow}</p>
              <h3 className="font-display mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{b.title}</h3>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">{b.text}</p>
              <ul className="mt-6 space-y-3">
                {b.points.map((p) => (
                  <li key={p} className="flex items-center gap-3 text-[15px] text-slate-700">
                    <span className="flex size-6 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.15}>
              <motion.div whileHover={{ rotate: i % 2 ? 1 : -1, y: -6 }} transition={{ type: 'spring', stiffness: 200, damping: 20 }} className="mx-auto max-w-md">
                {b.mock}
              </motion.div>
            </Reveal>
          </div>
        ))}
      </div>
    </section>
  )
}

const ROLES = [
  { key: 'owner', icon: LayoutGrid, label: 'Владелец', points: ['Дашборд выручки и посещаемости', 'Финансы, долги и зарплаты тренеров', 'Филиалы, залы, сотрудники и права', 'CRM: заявки с сайта и пробные занятия'] },
  { key: 'coach', icon: Dumbbell, label: 'Тренер', points: ['Своё расписание и группы', 'Отметка посещаемости за секунды', 'Программы тренировок и рационы', 'Статистика и рейтинги спортсменов'] },
  { key: 'athlete', icon: Flame, label: 'Спортсмен', points: ['QR-пропуск и остаток занятий', 'Дни и часы тренировок своей группы', '«Мой день»: план, питание, самочувствие', 'Чат с тренером'] },
  { key: 'parent', icon: Users, label: 'Родитель', points: ['Несколько детей в одном кабинете', 'Посещаемость и пропуски', 'Абонементы и оплаты', 'Связь с тренером ребёнка'] },
  { key: 'home', icon: House, label: 'Тренируюсь дома', points: ['Регистрация за минуту, без клуба', 'AI-тренер: программа тренировок дома и рацион под цель', '«Мой день»: упражнения, питание, вода, сон и вес', 'AI-ассистент отвечает на вопросы и ведёт дневник'] },
]

function Roles() {
  const [active, setActive] = useState('owner')
  const role = ROLES.find((r) => r.key === active)
  return (
    <section className="bg-slate-50 py-28">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <SectionTitle dark={false} center eyebrow="Для каждого участника" title="Свой кабинет для" accent="каждой роли" />
        <div className="mx-auto mb-8 flex w-fit flex-wrap justify-center gap-1 rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200">
          {ROLES.map((r) => (
            <button key={r.key} onClick={() => setActive(r.key)} className={clsx('relative flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors', active === r.key ? 'text-white' : 'text-slate-600 hover:text-slate-900')}>
              {active === r.key && <motion.span layoutId="role-pill" className="absolute inset-0 rounded-xl bg-slate-900" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <r.icon className="relative size-4" />
              <span className="relative">{r.label}</span>
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: EASE_OUT }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {role.points.map((p, i) => (
              <motion.div key={p} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                <span className="font-display text-2xl font-light text-slate-300 tabular-nums">0{i + 1}</span>
                <span className="font-medium text-slate-800">{p}</span>
              </motion.div>
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  )
}

function Pricing({ plans }) {
  const navigate = useNavigate()
  const featured = plans.length > 1 ? 1 : 0
  return (
    <section id="pricing" className="relative overflow-hidden bg-night-950 py-28">
      <div className="absolute top-0 left-1/2 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-brand-600/10 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
        <SectionTitle center eyebrow="Тарифы" title="Прозрачные цены," accent="без сюрпризов" text="14 дней бесплатно на любом тарифе. Отключить можно в любой момент." />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.08}>
              <motion.div
                whileHover={{ y: -6 }}
                className={clsx(
                  'relative flex h-full flex-col rounded-3xl border p-8',
                  i === featured ? 'border-gold-400/40 bg-gradient-to-b from-[#1d1a12] to-night-900 shadow-[0_30px_80px_-30px_rgba(229,191,95,0.35)]' : 'border-white/[0.08] bg-night-900',
                )}
              >
                {i === featured && <span className="eyebrow absolute -top-3 left-8 bg-gradient-to-r from-gold-300 to-gold-500 px-3 py-1 text-night-950">Популярный</span>}
                <p className="eyebrow text-slate-400">{p.name}</p>
                <p className="font-display mt-4 text-5xl font-light text-white">
                  ${p.price_month}
                  <span className="text-base text-slate-500"> / мес</span>
                </p>
                <ul className="mt-7 flex-1 space-y-3 text-sm text-slate-300">
                  <li className="flex gap-3"><Check className="size-4 text-gold-300" /> {p.max_athletes ? `до ${p.max_athletes} спортсменов` : 'Без лимита спортсменов'}</li>
                  <li className="flex gap-3"><Check className="size-4 text-gold-300" /> {p.max_branches ? `${p.max_branches} филиал(а)` : 'Любое число филиалов'}</li>
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-3"><Check className="size-4 text-gold-300" /> {f}</li>
                  ))}
                </ul>
                <button
                  onClick={() => navigate('/register?mode=club')}
                  className={clsx(
                    'mt-8 cursor-pointer py-3.5 text-[11.5px] font-bold tracking-[0.2em] uppercase transition',
                    i === featured ? 'bg-gradient-to-r from-gold-300 to-gold-500 text-night-950 hover:brightness-110' : 'border border-white/15 text-white hover:border-white/40',
                  )}
                >
                  Попробовать бесплатно
                </button>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

const FAQ = [
  ['Подойдёт ли система для моего вида спорта?', 'Да. Направления, группы, тарифы и шаблоны статистики настраиваются под любой спорт — от единоборств до плавания и йоги. Можно создавать собственные метрики.'],
  ['Сколько клубов и филиалов можно подключить?', 'Каждый клуб — отдельное изолированное пространство. Внутри — неограниченное число филиалов, залов и направлений (в зависимости от тарифа).'],
  ['Как спортсмены отмечаются на тренировке?', 'У каждого спортсмена есть персональный QR-код в кабинете. На рецепции его сканируют — посещение фиксируется, занятие списывается с абонемента автоматически.'],
  ['Видит ли родитель данные ребёнка?', 'Да, в кабинете родителя доступны расписание, посещаемость, абонементы и чат с тренером. Если детей несколько — переключение в один клик.'],
  ['Безопасны ли данные клуба?', 'Данные каждого клуба изолированы, доступ разграничен по ролям, пароли хранятся в зашифрованном виде.'],
]

function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="bg-white py-28">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <SectionTitle dark={false} center eyebrow="FAQ" title="Частые" accent="вопросы" />
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {FAQ.map(([q, a], i) => (
            <div key={q}>
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full cursor-pointer items-center justify-between gap-6 py-6 text-left">
                <span className="font-display text-[17px] font-semibold text-slate-900">{q}</span>
                <motion.span animate={{ rotate: open === i ? 180 : 0 }} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100">
                  <ChevronDown className="size-4 text-slate-600" />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
                    <p className="pb-6 text-[15px] leading-relaxed text-slate-500">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Cta({ featured }) {
  const navigate = useNavigate()
  return (
    <section className="relative overflow-hidden bg-night-950 py-28">
      <motion.div
        className="absolute top-1/2 left-1/2 size-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold-500/10 blur-3xl"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
      />
      <Reveal className="relative mx-auto max-w-3xl px-5 text-center sm:px-8">
        <Trophy className="mx-auto size-10 text-gold-300" strokeWidth={1.25} />
        <h2 className="font-display mt-6 text-4xl font-extralight tracking-tight text-white sm:text-6xl">
          Готовы вывести клуб <span className="text-gold font-bold">на новый уровень?</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-slate-400">Создайте клуб за минуту или посмотрите живую демо-версию с реальными данными.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <button onClick={() => navigate('/register?mode=club')} className="cursor-pointer bg-white px-8 py-4 text-[12px] font-bold tracking-[0.2em] text-night-950 uppercase transition hover:-translate-y-0.5">
            Подать заявку на клуб
          </button>
          {featured && (
            <button onClick={() => navigate(`/c/${featured}`)} className="cursor-pointer border border-white/20 px-8 py-4 text-[12px] font-bold tracking-[0.2em] text-white uppercase transition hover:border-gold-300/60">
              Страница демо-клуба
            </button>
          )}
        </div>
      </Reveal>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-white/[0.06] bg-night-950 py-14 text-sm text-slate-500">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-5 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-2.5">
            <LogoMark className="size-8" inverted />
            <span className="font-display font-extrabold tracking-[-0.035em] text-white">GrandFit</span>
          </div>
          <p className="mt-4 max-w-xs leading-relaxed">Платформа управления спортивными клубами, секциями и фитнес-центрами.</p>
        </div>
        <div>
          <p className="eyebrow mb-4 text-slate-300">Продукт</p>
          <ul className="space-y-2.5">
            {NAV.map(([href, label]) => (
              <li key={href}><a href={href} className="transition hover:text-white">{label}</a></li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4 text-slate-300">Аккаунт</p>
          <ul className="space-y-2.5">
            <li><Link to="/login" className="transition hover:text-white">Вход</Link></li>
            <li><Link to="/register?mode=club" className="transition hover:text-white">Регистрация клуба</Link></li>
            <li><Link to="/register?mode=home" className="transition hover:text-white">Тренируюсь дома</Link></li>
            <li><a href="/docs" className="transition hover:text-white">API документация</a></li>
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4 text-slate-300">Статус</p>
          <p className="flex items-center gap-2">
            <motion.span className="size-2 rounded-full bg-emerald-400" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 2, repeat: Infinity }} />
            Все системы работают
          </p>
        </div>
      </div>
      <div className="mx-auto mt-12 flex max-w-7xl flex-wrap justify-between gap-3 border-t border-white/[0.06] px-5 pt-8 text-xs sm:px-8">
        <span>© {new Date().getFullYear()} GrandFit</span>
        <span className="flex items-center gap-1.5"><UserRound className="size-3.5" /> Сделано для тренеров и спортсменов</span>
      </div>
    </footer>
  )
}

export default function Landing() {
  const { data } = useApi('showcase', '/public/showcase', null, { staleTime: 60_000 })
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 })

  useEffect(() => {
    document.documentElement.style.scrollBehavior = 'smooth'
    return () => {
      document.documentElement.style.scrollBehavior = ''
    }
  }, [])

  return (
    <div className="bg-night-950 font-sans antialiased">
      <motion.div className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-gradient-to-r from-gold-300 via-gold-400 to-gold-600" style={{ scaleX: progress }} />
      <Navbar />
      <Hero stats={data?.stats} />
      <Marquee />
      {data && (
        <>
          <Disciplines items={data.disciplines} />
          <Slots slots={data.slots} />
          <Leaders items={data.top_athletes} />
        </>
      )}
      <Features />
      <Showcase />
      <Roles />
      {data && <Pricing plans={data.plans} />}
      <Faq />
      <Cta featured={data?.featured_club} />
      <Footer />
      <motion.a
        href="#"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 2, type: 'spring' }}
        whileHover={{ scale: 1.08 }}
        className="fixed right-6 bottom-6 z-40 flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-gold-300 to-gold-600 text-night-950 shadow-[0_10px_40px_-5px_rgba(229,191,95,0.6)]"
        title="Наверх"
        onClick={(e) => {
          e.preventDefault()
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      >
        <ArrowRight className="size-5 -rotate-90" />
      </motion.a>
    </div>
  )
}
