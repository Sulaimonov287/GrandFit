import clsx from 'clsx'
import { Check, Languages } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { EASE_OUT } from '@/components/motion'
import { LANGS, getLang, onLangChange, setLang } from '@/i18n'

export function useLang() {
  const [lang, set] = useState(getLang)
  useEffect(() => onLangChange(set), [])
  return lang
}

/** Language button: RU / TJ / EN. `variant="dark"` for dark backgrounds (landing, auth hero). */
export function LanguageSwitcher({ variant = 'light', align = 'right' }) {
  const lang = useLang()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const currentLang = LANGS.find((l) => l.code === lang)

  useEffect(() => {
    if (!open) return
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div ref={ref} className="relative" translate="no">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Язык / Забон / Language"
        className={clsx(
          'flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold transition',
          variant === 'dark' ? 'text-white/80 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
        )}
      >
        <Languages className="size-[18px]" />
        <span className="tabular-nums">{currentLang.short}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className={clsx(
              'absolute top-12 z-50 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-pop',
              align === 'right' ? 'right-0' : 'left-0',
            )}
          >
            {LANGS.map((l) => (
              <li key={l.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={l.code === lang}
                  onClick={() => {
                    setLang(l.code)
                    setOpen(false)
                  }}
                  className={clsx(
                    'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition',
                    l.code === lang ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-600 hover:bg-slate-50',
                  )}
                >
                  <span className="w-7 rounded-md bg-slate-900 py-0.5 text-center text-[10px] font-bold tracking-wide text-white">{l.short}</span>
                  <span className="flex-1">{l.label}</span>
                  {l.code === lang && <Check className="size-4 text-brand-600" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
