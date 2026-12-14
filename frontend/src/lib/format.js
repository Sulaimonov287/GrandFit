import { differenceInYears, format, formatDistanceToNowStrict, isToday, isTomorrow, parseISO } from 'date-fns'
import { dateLocale, numberLocale } from '@/i18n/dateLocale'

let currency = 'TJS'
export const setCurrency = (c) => {
  currency = c || 'TJS'
}

const toDate = (v) => (v instanceof Date ? v : typeof v === 'string' ? parseISO(v) : new Date(v))

export const money = (v, opts = {}) => {
  const n = Number(v ?? 0)
  const formatted = new Intl.NumberFormat(numberLocale(), {
    maximumFractionDigits: opts.decimals ?? (Number.isInteger(n) ? 0 : 2),
  }).format(n)
  return opts.plain ? formatted : `${formatted} ${currency}`
}

export const num = (v, d = 0) => new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: d }).format(Number(v ?? 0))

export const fmtDate = (v, pattern = 'd MMM yyyy') => (v ? format(toDate(v), pattern, { locale: dateLocale() }) : '—')
export const fmtTime = (v) => (v ? format(toDate(v), 'HH:mm') : '')
export const fmtDateTime = (v) => (v ? format(toDate(v), 'd MMM, HH:mm', { locale: dateLocale() }) : '—')
export const fromNow = (v) => (v ? formatDistanceToNowStrict(toDate(v), { locale: dateLocale(), addSuffix: true }) : '')

export const humanDay = (v) => {
  const d = toDate(v)
  if (isToday(d)) return 'Сегодня'
  if (isTomorrow(d)) return 'Завтра'
  return format(d, 'EEEE, d MMM', { locale: dateLocale() })
}

/** Group age limits in words: «10–15 лет», «от 16 лет», «до 12 лет». */
export const ageRange = (min, max) => {
  if (min && max) return `${min}–${max} ${pluralize(max, ['год', 'года', 'лет'])}`
  if (min) return `от ${min} ${pluralize(min, ['года', 'лет', 'лет'])}`
  if (max) return `до ${max} ${pluralize(max, ['года', 'лет', 'лет'])}`
  return null
}
/** Like humanDay, but short enough for a narrow column: «Сегодня», «Завтра», «пт, 18 дек.» */
export const shortDay = (v) => {
  const d = toDate(v)
  if (isToday(d)) return 'Сегодня'
  if (isTomorrow(d)) return 'Завтра'
  return format(d, 'EEEEEE, d MMM', { locale: dateLocale() })
}
export const age = (birth) => (birth ? differenceInYears(new Date(), toDate(birth)) : null)

export const pluralize = (n, [one, few, many]) => {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

export const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

/** ISO yyyy-MM-dd for inputs/queries (local date, not UTC). */
export const isoDate = (d = new Date()) => format(d, 'yyyy-MM-dd')
export const isoLocal = (d) => format(d, "yyyy-MM-dd'T'HH:mm:ss")
