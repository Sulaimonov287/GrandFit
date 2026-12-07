/** date-fns locale for the current UI language (date-fns ships no Tajik locale — a small one is built here). */
import { enUS, ru } from 'date-fns/locale'
import { getLang } from './index'

const TG_MONTHS = ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр']
const TG_MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const TG_DAYS = ['якшанбе', 'душанбе', 'сешанбе', 'чоршанбе', 'панҷшанбе', 'ҷумъа', 'шанбе']
const TG_DAYS_SHORT = ['яш', 'дш', 'сш', 'чш', 'пш', 'ҷм', 'шб']

const TG_UNITS = {
  xSeconds: 'сония',
  halfAMinute: 'ним дақиқа',
  xMinutes: 'дақиқа',
  aboutXHours: 'соат',
  xHours: 'соат',
  xDays: 'рӯз',
  aboutXWeeks: 'ҳафта',
  xWeeks: 'ҳафта',
  aboutXMonths: 'моҳ',
  xMonths: 'моҳ',
  aboutXYears: 'сол',
  xYears: 'сол',
  overXYears: 'сол',
  almostXYears: 'сол',
  lessThanXSeconds: 'сония',
  lessThanXMinutes: 'дақиқа',
}

const tg = {
  ...ru,
  code: 'tg',
  localize: {
    ...ru.localize,
    month: (n, opts = {}) => (opts.width === 'abbreviated' || opts.width === 'narrow' ? TG_MONTHS_SHORT : TG_MONTHS)[n],
    day: (n, opts = {}) => (opts.width === 'short' || opts.width === 'narrow' || opts.width === 'abbreviated' ? TG_DAYS_SHORT : TG_DAYS)[n],
  },
  formatDistance: (token, count, options = {}) => {
    const text = token === 'halfAMinute' ? TG_UNITS.halfAMinute : `${count} ${TG_UNITS[token] ?? ''}`.trim()
    if (!options.addSuffix) return text
    return options.comparison > 0 ? `баъд аз ${text}` : `${text} пеш`
  },
}

export function dateLocale() {
  const lang = getLang()
  return lang === 'en' ? enUS : lang === 'tg' ? tg : ru
}

export function numberLocale() {
  const lang = getLang()
  return lang === 'en' ? 'en-US' : 'ru-RU'
}
