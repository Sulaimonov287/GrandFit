import clsx from 'clsx'
import { LogIn, LogOut } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { ROLES } from '@/lib/constants'
import { Logo } from './Logo'

export const PUBLIC_LINKS = [
  ['/clubs', 'Клубы'],
  ['/trainers', 'Тренеры'],
  ['/market', 'Маркетплейс'],
]

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

/** Makes it obvious who is signed in on public pages: name + role, link to the cabinet, logout. */
export function SignedInAs({ user, onLogout }) {
  return (
    <div className="flex items-center gap-1.5">
      <Link to="/" title="Открыть кабинет" className="flex h-11 items-center gap-2.5 rounded-xl bg-white/5 pr-3 pl-1.5 hover:bg-white/10">
        <span className="flex size-8 items-center justify-center rounded-lg bg-amber-300 text-xs font-bold text-slate-900">{initials(user.full_name)}</span>
        <span className="hidden text-left leading-tight lg:block">
          <span className="block max-w-40 truncate text-sm font-semibold text-white">{user.full_name}</span>
          <span className="block text-[11px] text-slate-400">{ROLES[user.role] || user.role} · кабинет</span>
        </span>
      </Link>
      <button type="button" onClick={onLogout} title="Выйти из аккаунта" className="flex size-11 cursor-pointer items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white">
        <LogOut className="size-4.5" />
      </button>
    </div>
  )
}

/** Header of the pages anyone can open without an account (view only). */
export function PublicHeader() {
  const { user, logout } = useAuth()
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
            <SignedInAs user={user} onLogout={logout} />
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
