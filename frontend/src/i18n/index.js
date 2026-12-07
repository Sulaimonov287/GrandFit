/**
 * GrandFit i18n — gettext style: the Russian source text is the key, `dictionary.js`
 * holds English and Tajik. Two ways to use it:
 *   - `t('Привет, {0}!', name)` in code;
 *   - the DOM layer (`dom.js`) translates rendered text automatically, so existing
 *     components need no changes.
 * Club data (names, groups, tariffs) is shown as entered — it is not in the dictionary.
 */
import { EXACT, TEMPLATES } from './dictionary'

export const LANGS = [
  { code: 'ru', short: 'RU', label: 'Русский' },
  { code: 'tg', short: 'TJ', label: 'Тоҷикӣ' },
  { code: 'en', short: 'EN', label: 'English' },
]

const STORAGE_KEY = 'gf_lang'
const CYRILLIC = /[А-Яа-яЁё]/

function stored() {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return LANGS.some((l) => l.code === v) ? v : 'ru'
  } catch {
    return 'ru'
  }
}

let current = stored()
const listeners = new Set()

export const getLang = () => current

export function setLang(code) {
  if (!LANGS.some((l) => l.code === code) || code === current) return
  current = code
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    /* private mode — keep it for this tab only */
  }
  document.documentElement.lang = code
  listeners.forEach((fn) => fn(code))
}

export function onLangChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---------------------------------------------------------------- templates -> regexes
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const compiled = Object.entries(TEMPLATES)
  .map(([ru, tr]) => {
    const order = []
    const source = ru
      .split(/(\{\d\})/)
      .map((part) => {
        const m = part.match(/^\{(\d)\}$/)
        if (!m) return escape(part)
        order.push(Number(m[1]))
        return '(.+?)'
      })
      .join('')
    // longer static text = more specific; try those first
    return { re: new RegExp(`^${source}$`), order, tr, weight: ru.replace(/\{\d\}/g, '').length }
  })
  .sort((a, b) => b.weight - a.weight)

function fill(template, values, lang) {
  return template.replace(/\{(\d)\}/g, (_, i) => {
    const v = values[Number(i)] ?? ''
    return EXACT[v]?.[lang] ?? v
  })
}

/** Translate one piece of UI text into `lang` (unknown text is returned unchanged). */
export function translate(text, lang = current) {
  if (lang === 'ru' || !text || !CYRILLIC.test(text)) return text
  const lead = text.match(/^\s*/)[0]
  const trail = text.match(/\s*$/)[0]
  const core = text.trim().replace(/\s+/g, ' ')
  const hit = EXACT[core]
  if (hit) return lead + hit[lang] + trail
  // "📚 Учёба", "• Срок:", "Тренер:" — translate the words, keep emoji / bullets / punctuation
  const parts = core.match(/^([^\p{L}\d«(]*)(.*?)([:.,!?…]*)$/u)
  if (parts && (parts[1] || parts[3]) && EXACT[parts[2]]) return lead + parts[1] + EXACT[parts[2]][lang] + parts[3] + trail
  for (const t of compiled) {
    const m = core.match(t.re)
    if (m) {
      const values = []
      t.order.forEach((idx, i) => {
        values[idx] = m[i + 1]
      })
      return lead + fill(t.tr[lang], values, lang) + trail
    }
  }
  return text
}

/** For code: t('Добро пожаловать, {0}!', name) */
export function t(text, ...args) {
  const out = current === 'ru' ? text : EXACT[text]?.[current] ?? TEMPLATES[text]?.[current] ?? text
  return args.length ? out.replace(/\{(\d)\}/g, (_, i) => args[Number(i)] ?? '') : out
}

document.documentElement.lang = current
