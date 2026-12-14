import clsx from 'clsx'
import { Inbox, TrendingDown, TrendingUp } from 'lucide-react'
import { motion } from 'motion/react'
import { useId } from 'react'
import { initials } from '@/lib/format'
import { AnimatedNumber, EASE_OUT, fadeUp, SPRING } from '../motion'
import { useScrollFade } from './scrollFade'

const TONES = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/15',
}

export function Badge({ tone = 'slate', dot, children, className }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function StatusBadge({ map, value }) {
  const item = map[value]
  if (!item) return <Badge>{value}</Badge>
  return (
    <Badge tone={item.tone} dot>
      {item.label}
    </Badge>
  )
}

const AVATAR_COLORS = [
  'from-indigo-500 to-violet-500',
  'from-sky-500 to-cyan-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-pink-500',
  'from-fuchsia-500 to-purple-500',
]

export function Avatar({ name = '', src, size = 'md', className }) {
  const sizes = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg', xl: 'size-20 text-2xl' }
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
  if (src) return <img src={src} alt={name} className={clsx('shrink-0 rounded-full object-cover', sizes[size], className)} />
  return (
    <div
      className={clsx(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white',
        color,
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </div>
  )
}

export function Card({ className, children, ...props }) {
  return (
    <div className={clsx('card', className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ title, description, action, className }) {
  return (
    <div className={clsx('flex items-start justify-between gap-3 px-5 pt-5 pb-3', className)}>
      <div>
        <h3 className="font-display text-[15px] font-bold tracking-[-0.01em] text-slate-900">{title}</h3>
        {description && <p className="mt-0.5 text-[13px] text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function Spinner({ className }) {
  return (
    <div className={clsx('flex items-center justify-center py-16', className)}>
      <div className="size-8 animate-spin rounded-full border-[3px] border-brand-100 border-t-brand-600" />
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={clsx('animate-pulse rounded-lg bg-slate-200/70', className)} />
}

export function EmptyState({ icon: Icon = Inbox, title = 'Пока пусто', description, action, className }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
      className={clsx('flex flex-col items-center justify-center px-6 py-14 text-center', className)}
    >
      <motion.div
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50 ring-1 ring-slate-200/60"
      >
        <Icon className="size-6.5 text-slate-400" />
      </motion.div>
      <h3 className="text-[15px] font-semibold text-slate-800">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  )
}

/** Page title + actions. On phones the action buttons stretch into even rows; the last (primary) one is full width. */
export function PageHeader({ title, description, actions, children }) {
  return (
    <div className="mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: EASE_OUT }}>
        <h1 className="font-display text-[24px] leading-tight font-extrabold tracking-[-0.03em] text-slate-900 sm:text-[30px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        {children}
      </motion.div>
      {actions && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08, ease: EASE_OUT }}
          className="flex flex-wrap items-center gap-2 max-sm:*:flex-1 max-sm:[&>*:last-child]:basis-full max-sm:[&_button]:w-full"
        >
          {actions}
        </motion.div>
      )}
    </div>
  )
}

const ICON_TONES = {
  brand: 'bg-brand-50 text-brand-600',
  green: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  sky: 'bg-sky-50 text-sky-600',
  violet: 'bg-violet-50 text-violet-600',
}

export function StatCard({ label, value, format, icon: Icon, tone = 'brand', delta, hint, className }) {
  return (
    <motion.div
      variants={fadeUp}
      initial="hidden"
      animate="show"
      whileHover={{ y: -3, transition: SPRING }}
      className={clsx('card group relative min-w-0 overflow-hidden p-3.5 transition-shadow duration-300 hover:shadow-pop sm:p-5', className)}
    >
      <div className="pointer-events-none absolute -top-14 -right-14 size-36 rounded-full bg-gradient-to-br from-brand-200/70 to-fuchsia-200/60 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-2">
        <p className="min-w-0 text-xs leading-snug font-medium text-slate-500 sm:text-[13px]">{label}</p>
        {Icon && (
          <div className={clsx('flex size-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 sm:size-9', ICON_TONES[tone])}>
            <Icon className="size-4 sm:size-4.5" strokeWidth={2.2} />
          </div>
        )}
      </div>
      <p className="font-display relative mt-1.5 truncate text-[21px] leading-tight font-extrabold tracking-[-0.03em] text-slate-900 tabular-nums sm:mt-2 sm:text-[28px]">
        {typeof value === 'number' ? <AnimatedNumber value={value} format={format} /> : value}
      </p>
      <div className="relative mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug sm:mt-1.5 sm:text-xs">
        {delta != null && (
          <span
            className={clsx(
              'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold',
              delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
            )}
          >
            {delta >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {Math.abs(delta)}%
          </span>
        )}
        {hint && <span className="text-slate-500">{hint}</span>}
      </div>
    </motion.div>
  )
}

export function Tabs({ tabs, value, onChange, className }) {
  const id = useId()
  const fade = useScrollFade(value)
  return (
    <div ref={fade.ref} style={fade.style} role="tablist" className={clsx('flex gap-0.5 overflow-x-auto border-b border-slate-200 [scrollbar-width:none] sm:gap-1 [&::-webkit-scrollbar]:hidden', className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx(
            'relative flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:text-sm',
            value === t.value ? 'text-brand-700' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {t.icon && <t.icon className="size-4" />}
          {t.label}
          {t.count != null && (
            <span
              className={clsx(
                'rounded-full px-1.5 py-px text-[11px] font-semibold',
                value === t.value ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500',
              )}
            >
              {t.count}
            </span>
          )}
          {value === t.value && (
            <motion.span layoutId={`tab-${id}`} transition={SPRING} className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />
          )}
        </button>
      ))}
    </div>
  )
}

export function Progress({ value, max = 100, tone = 'brand', className }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100))
  const colors = { brand: 'bg-brand-500', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500' }
  return (
    <div className={clsx('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <motion.div
        className={clsx('h-full rounded-full', colors[tone])}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.9, ease: EASE_OUT }}
      />
    </div>
  )
}

export function KeyValue({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{children ?? '—'}</span>
    </div>
  )
}
