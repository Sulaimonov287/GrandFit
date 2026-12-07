import clsx from 'clsx'
import { LogIn } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Logo } from './Logo'

export const PUBLIC_LINKS = [
  ['/clubs', 'Клубы'],
  ['/coaches', 'Тренеры'],
  ['/market', 'Маркетплейс'],
]

/** Header of the pages anyone can open without an account (view only). */
export function PublicHeader() {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-night-950 text-white">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="shrink-0"><Logo dark /></Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {PUBLIC_LINKS.map(([to, label]) => (
            <NavLink key={to} to={to} className={({ isActive }) => clsx('rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white')}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto">
          {user ? (
            <Link to="/" className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900">Кабинет</Link>
          ) : (
            <Link to="/login" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900">
              <LogIn className="size-4" /> Войти
            </Link>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-4 pb-3 md:hidden">
        {PUBLIC_LINKS.map(([to, label]) => (
          <NavLink key={to} to={to} className={({ isActive }) => clsx('shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium', isActive ? 'bg-white/10 text-white' : 'text-slate-400')}>
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}

/** Small banner for guests: what they can do and how to get more. */
export function GuestNote({ children }) {
  const { user } = useAuth()
  if (user) return null
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {children} <Link to="/login" className="font-semibold underline underline-offset-2">Войти</Link>
    </div>
  )
}
