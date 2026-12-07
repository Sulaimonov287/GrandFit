import clsx from 'clsx'
import { GraduationCap, Keyboard, Monitor, Moon, SlidersHorizontal, Sparkles, Sun } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { LANGS, setLang } from '@/i18n'
import { usePrefs } from '@/prefs/PrefsProvider'
import { useLang } from './LanguageSwitcher'
import { EASE_OUT, SPRING } from './motion'
import { Switch } from './ui'

/** Sun ↔ moon morphing toggle. */
export function ThemeToggle() {
  const { resolved, toggleTheme } = usePrefs()
  const dark = resolved === 'dark'
  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      onClick={(e) => toggleTheme(e)}
      title={dark ? 'Светлая тема' : 'Тёмная тема'}
      aria-label="Переключить тему"
      className="relative flex size-10 cursor-pointer items-center justify-center overflow-hidden rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={dark ? 'moon' : 'sun'}
          initial={{ y: 18, rotate: -90, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -18, rotate: 90, opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE_OUT }}
        >
          {dark ? <Moon className="size-5 text-brand-400" /> : <Sun className="size-5 text-amber-500" />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}

const THEMES = [
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'system', label: 'Авто', icon: Monitor },
]

/** Header popover with personal interface settings. */
export function PrefsMenu() {
  const { theme, setTheme, simple, setSimple } = usePrefs()
  const lang = useLang()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={() => setOpen((o) => !o)}
        title="Настройки интерфейса"
        className={clsx('flex size-10 cursor-pointer items-center justify-center rounded-xl transition', open ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800')}
      >
        <SlidersHorizontal className="size-5" />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 z-30 mt-2 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-pop"
          >
            <p className="text-sm font-semibold text-slate-900">Интерфейс</p>

            <p className="mt-4 mb-2 text-xs font-medium text-slate-500">Оформление</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  onClick={(e) => setTheme(t.value, e)}
                  className={clsx('relative flex cursor-pointer flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors', theme === t.value ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800')}
                >
                  {theme === t.value && <motion.span layoutId="theme-pill" transition={SPRING} className="absolute inset-0 rounded-lg bg-white shadow-sm" />}
                  <t.icon className="relative size-4" />
                  <span className="relative">{t.label}</span>
                </button>
              ))}
            </div>

            {/* on phones the language button is not in the header — it lives here */}
            <p className="mt-4 mb-2 text-xs font-medium text-slate-500">Язык / Забон / Language</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" translate="no">
              {LANGS.map((l) => (
                <button
                  key={l.code}
                  onClick={() => setLang(l.code)}
                  className={clsx('cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors', lang === l.code ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Sparkles className="size-4 text-brand-500" /> Простой режим
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">Только основные разделы. Финансы, CRM, статистика и турниры скрыты.</p>
                </div>
                <Switch checked={simple} onChange={setSimple} />
              </div>
            </div>

            <button
              onClick={() => {
                setOpen(false)
                window.dispatchEvent(new Event('gf:tour'))
              }}
              className="mt-3 flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <GraduationCap className="size-4.5 text-emerald-500" /> Пройти обучение заново
            </button>
            <div className="flex items-center gap-3 px-3 py-2 text-xs text-slate-500">
              <Keyboard className="size-4" /> Быстрый поиск —
              <kbd className="rounded-md border border-slate-200 px-1.5 py-0.5 font-sans text-[11px]">Ctrl K</kbd>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
