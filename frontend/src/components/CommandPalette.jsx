import clsx from 'clsx'
import { CircleUser, CornerDownLeft, Search, User } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { navFor } from './layout/nav'
import { EASE_OUT } from './motion'

/** Global ⌘K / Ctrl+K palette: jump to any section or find an athlete. */
export function CommandPalette({ open, onClose }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const [q, setQ] = useState('')
  const [index, setIndex] = useState(0)
  const search = useDeferredValue(q.trim())

  const { data: athletes = [] } = useApi('athletes', '/athletes', { q: search, limit: 6 }, { enabled: open && auth.isStaff && search.length >= 2 })

  const items = useMemo(() => {
    const pages = [...navFor(auth), { section: 'Аккаунт', items: [{ to: '/account', label: 'Мой профиль', hint: 'Почта, уведомления, пароль', icon: CircleUser }] }]
      .flatMap((s) => s.items.map((i) => ({ ...i, group: s.section })))
      .filter((i) => !search || i.label.toLowerCase().includes(search.toLowerCase()))
      .map((i) => ({ key: i.to, label: i.label, hint: i.hint || i.group, icon: i.icon, to: i.to }))
    const people = search.length >= 2 ? athletes.slice(0, 6).map((a) => ({ key: `a${a.id}`, label: a.full_name, hint: a.groups.join(', ') || 'Спортсмен', icon: User, to: `/athletes/${a.id}` })) : []
    return [...people, ...pages]
  }, [auth, search, athletes])

  useEffect(() => {
    if (open) {
      setQ('')
      setIndex(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  const go = (item) => {
    if (!item) return
    navigate(item.to)
    onClose()
  }

  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(items.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      go(items[index])
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.12 } }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-pop ring-1 ring-slate-900/10"
          >
            <div className="flex items-center gap-3 border-b border-slate-100 px-4">
              <Search className="size-5 text-slate-400" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setIndex(0)
                }}
                onKeyDown={onKey}
                placeholder={auth.isStaff ? 'Раздел или имя спортсмена…' : 'Куда перейти?'}
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-slate-400"
              />
              <kbd className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-400">Esc</kbd>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {items.length === 0 && <p className="py-10 text-center text-sm text-slate-400">Ничего не найдено</p>}
              {items.map((item, i) => (
                <button
                  key={item.key}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => go(item)}
                  className={clsx('relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left', i === index ? 'text-brand-800' : 'text-slate-700')}
                >
                  {i === index && <motion.span layoutId="cmdk-active" className="absolute inset-0 rounded-xl bg-brand-50" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <span className={clsx('relative flex size-8 items-center justify-center rounded-lg', i === index ? 'bg-white shadow-sm' : 'bg-slate-100')}>
                    <item.icon className="size-4" />
                  </span>
                  <span className="relative flex-1 truncate text-sm font-medium">{item.label}</span>
                  <span className="relative truncate text-xs text-slate-400">{item.hint}</span>
                  {i === index && <CornerDownLeft className="relative size-3.5 text-brand-500" />}
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
