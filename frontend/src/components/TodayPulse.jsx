import clsx from 'clsx'
import { format, parseISO } from 'date-fns'
import { dateLocale } from '@/i18n/dateLocale'
import { Plus, QrCode, Radio } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { ROLES } from '@/lib/constants'
import { fmtTime, pluralize } from '@/lib/format'
import { useRealtime } from '@/realtime/RealtimeProvider'
import { EASE_OUT } from './motion'

const DAY_START = 6
const DAY_END = 23
const pos = (d) => Math.min(100, Math.max(0, ((d.getHours() + d.getMinutes() / 60 - DAY_START) / (DAY_END - DAY_START)) * 100))

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

function Clock({ now }) {
  return (
    <div className="font-display flex items-baseline text-[64px] leading-none font-extralight tracking-tight text-white tabular-nums sm:text-[76px]">
      {format(now, 'HH')}
      <motion.span animate={{ opacity: [1, 0.15, 1] }} transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }} className="mx-0.5 -translate-y-1 text-gold-300">
        :
      </motion.span>
      {format(now, 'mm')}
    </div>
  )
}

/** Dark "command center" hero for the dashboard: live clock, one-line day summary and a session timeline. */
export function TodayPulse({ sessions = [], kpi }) {
  const { user, role, isAdmin } = useAuth()
  const refs = useRefs()
  const rt = useRealtime()
  const navigate = useNavigate()
  const now = useNow()
  const [hover, setHover] = useState(null)

  const items = useMemo(
    () =>
      sessions.map((s) => {
        const start = parseISO(s.start_at)
        const end = parseISO(s.end_at)
        return { ...s, start, end, color: refs.directionById[s.direction_id]?.color || '#e5bf5f' }
      }),
    [sessions, refs.directionById],
  )
  const done = items.filter((s) => s.end < now).length
  const live = items.find((s) => s.start <= now && s.end >= now)
  const next = items.find((s) => s.start > now)
  const nowPos = pos(now)

  const summary = (
    <>
      {items.length === 0 ? (
        <>Сегодня занятий нет — <b className="font-semibold text-white">хороший день</b> для планирования.</>
      ) : (
        <>
          <b className="font-semibold text-white">
            {items.length} {pluralize(items.length, ['тренировка', 'тренировки', 'тренировок'])}
          </b>{' '}
          сегодня, {done} уже {pluralize(done, ['прошла', 'прошли', 'прошли'])}.{' '}
          {live ? (
            <>
              Сейчас идёт <b className="text-gold-200">«{live.title}»</b>.
            </>
          ) : next ? (
            <>
              Следующая — <b className="text-gold-200">«{next.title}»</b> в {fmtTime(next.start_at)}.
            </>
          ) : (
            <>На сегодня всё завершено ✓</>
          )}
        </>
      )}
    </>
  )

  const chips = [
    ['Отметок сегодня', items.reduce((a, s) => a + (s.attended_count || 0), 0)],
    ['Активных спортсменов', kpi?.athletes_active ?? '—'],
    ['Сейчас онлайн', rt.online.size],
  ]

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE_OUT }}
      className="theme-fixed relative overflow-hidden rounded-3xl bg-night-950 p-6 text-slate-400 shadow-[0_30px_60px_-30px_rgba(2,6,23,0.6)] ring-1 ring-white/[0.06] sm:p-8"
    >
      {/* atmosphere */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_100%_0%,rgba(229,191,95,0.13),transparent_60%),radial-gradient(ellipse_60%_70%_at_0%_100%,rgba(99,102,241,0.16),transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage: 'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
          backgroundSize: '40px 40px',
          maskImage: 'linear-gradient(to bottom, black, transparent 85%)',
        }}
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow text-slate-500">
          Пульс дня · <span className="text-slate-300">{format(now, 'EEEE, d MMMM', { locale: dateLocale() })}</span>
        </p>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300">
            <motion.span className="size-1.5 rounded-full bg-emerald-400" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 2, repeat: Infinity }} />
            {rt.status === 'open' ? 'Онлайн' : 'Подключение…'}
          </span>
          <span className="rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1 text-xs font-semibold text-gold-200">{ROLES[role]}</span>
        </div>
      </div>

      <div className="relative mt-6 grid grid-cols-1 items-end gap-6 lg:grid-cols-[auto_1fr_auto]">
        <Clock now={now} />
        <div className="max-w-xl lg:pb-2">
          <p className="text-sm text-slate-500">{user?.club?.name}</p>
          <p className="mt-1 text-[17px] leading-relaxed text-slate-300">{summary}</p>
        </div>
        <div className="flex gap-2 lg:pb-2">
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => navigate('/attendance')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition hover:border-white/30"
          >
            <QrCode className="size-4" /> Check-in
          </motion.button>
          {isAdmin && (
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate('/athletes?new=1')}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-gold-300 to-gold-500 px-4 py-2.5 text-sm font-bold text-night-950 shadow-[0_8px_24px_-8px_rgba(229,191,95,0.6)]"
            >
              <Plus className="size-4" strokeWidth={2.5} /> Спортсмен
            </motion.button>
          )}
        </div>
      </div>

      {/* timeline */}
      <div className="relative mt-8">
        <div className="relative h-14">
          <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/10" />
          <motion.div
            className="absolute top-1/2 left-0 h-px -translate-y-1/2 bg-gradient-to-r from-gold-500/0 via-gold-400/60 to-gold-300"
            initial={{ width: 0 }}
            animate={{ width: `${nowPos}%` }}
            transition={{ duration: 1.4, ease: EASE_OUT, delay: 0.2 }}
          />
          {items.map((s, i) => {
            const left = pos(s.start)
            const width = Math.max(1.6, pos(s.end) - left)
            const isPast = s.end < now
            const isLive = s === live
            return (
              <motion.button
                key={s.id}
                onClick={() => navigate(`/attendance?session=${s.id}`)}
                onMouseEnter={() => setHover(s)}
                onMouseLeave={() => setHover(null)}
                initial={{ opacity: 0, scaleX: 0 }}
                animate={{ opacity: 1, scaleX: 1 }}
                transition={{ duration: 0.6, delay: 0.3 + i * 0.06, ease: EASE_OUT }}
                style={{ left: `${left}%`, width: `${width}%`, background: s.color, originX: 0, boxShadow: isLive ? `0 0 18px ${s.color}` : 'none' }}
                className={clsx('absolute top-1/2 h-3 -translate-y-1/2 cursor-pointer rounded-full transition-[height,opacity] hover:h-4', isPast && 'opacity-35')}
                title={`${fmtTime(s.start_at)}–${fmtTime(s.end_at)} · ${s.title}`}
              />
            )
          })}
          <motion.div className="absolute top-0 bottom-0 w-px bg-gold-300" initial={{ left: 0, opacity: 0 }} animate={{ left: `${nowPos}%`, opacity: 1 }} transition={{ duration: 1.4, ease: EASE_OUT, delay: 0.2 }}>
            <span className="absolute -top-1 left-1/2 flex -translate-x-1/2 items-center">
              <motion.span className="absolute size-3 rounded-full bg-gold-300/40" animate={{ scale: [1, 2.4], opacity: [0.7, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />
              <span className="relative size-2 rounded-full bg-gold-300" />
            </span>
          </motion.div>
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-600 tabular-nums">
          {[6, 9, 12, 15, 18, 21, 23].map((h) => (
            <span key={h}>{String(h).padStart(2, '0')}:00</span>
          ))}
        </div>
        <motion.div
          initial={false}
          animate={{ opacity: hover ? 1 : 0, y: hover ? 0 : 4 }}
          className="pointer-events-none absolute -top-9 left-0 rounded-lg border border-white/10 bg-night-800 px-3 py-1.5 text-xs text-white shadow-xl"
          style={{ left: hover ? `min(calc(${pos(hover.start)}% ), calc(100% - 220px))` : 0 }}
        >
          {hover && (
            <>
              <b>{fmtTime(hover.start_at)}–{fmtTime(hover.end_at)}</b> · {hover.title}
            </>
          )}
        </motion.div>
      </div>

      <div className="relative mt-6 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-5">
        {chips.map(([label, value]) => (
          <div key={label}>
            <p className="font-display text-2xl font-light text-white tabular-nums">{value}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
              {label === 'Сейчас онлайн' && <Radio className="size-3 text-emerald-400" />}
              {label}
            </p>
          </div>
        ))}
      </div>
    </motion.section>
  )
}
