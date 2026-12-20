import { ArrowRight, Lock, Mail } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '@/api/client'
import { homeFor } from '@/auth/home'
import { useAuth } from '@/auth/AuthContext'
import { GoogleButton } from '@/auth/GoogleButton'
import { Button, Field, Input } from '@/components/ui'
import { AuthShell } from './AuthShell'
import { SHOW_DEMO } from '@/lib/constants'
import { InstallApp } from '@/pwa/install'

const DEMO = [
  { email: 'admin@grandfit.app', label: 'Владелец' },
  { email: 'coach@grandfit.app', label: 'Тренер' },
  { email: 'athlete@grandfit.app', label: 'Спортсмен' },
  { email: 'parent@grandfit.app', label: 'Родитель' },
  { email: 'home@grandfit.app', label: 'Дома' },
  { email: 'super@grandfit.app', label: 'Super Admin' },
]

// TEMPORARY: test athletes in Boxing Club for checking broadcasts — remove together with the accounts
const TEST_ACCOUNTS = [
  { email: 'test.coach@grandfit.tj', label: 'Тест Тренер' },
  { email: 'test.athlete1@grandfit.tj', label: 'Тест Спортсмен 1' },
  { email: 'test.athlete2@grandfit.tj', label: 'Тест Спортсмен 2' },
  { email: 'test.athlete3@grandfit.tj', label: 'Тест Спортсмен 3' },
  { email: 'test.home@grandfit.unity.tj', label: 'Тест Дома' },
]
const TEST_PASSWORD = 'test1234'

/** Chrome: ask to save the login in Google Password Manager right after a successful sign-in (the form never reloads). */
function savePassword(id, password, name) {
  if (!('PasswordCredential' in window) || !navigator.credentials?.store) return
  navigator.credentials.store(new window.PasswordCredential({ id, password, name })).catch(() => {})
}

const AUDIENCES =['владельцев.', 'тренеров.', 'спортсменов.', 'родителей.']

/** Big two-tone heading; the gray line cycles through the roles that use the same login. */
function LoginHeading() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % AUDIENCES.length), 2400)
    return () => clearInterval(t)
  }, [])
  return (
    <div>
      <p className="eyebrow text-slate-400">GrandFit · вход</p>
      <h1 className="font-display mt-3 text-[46px] leading-[1.02] font-extrabold tracking-[-0.045em] text-[#111318]">Вход для</h1>
      <div className="relative h-[52px] overflow-hidden" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={i}
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '-100%', opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="font-display absolute inset-x-0 top-0 text-[46px] leading-[1.02] font-extrabold tracking-[-0.045em] whitespace-nowrap text-slate-300"
          >
            {AUDIENCES[i]}
          </motion.p>
        </AnimatePresence>
      </div>
      <p className="mt-4 text-sm text-slate-500">Роль и доступы определяет ваш клуб — просто войдите.</p>
    </div>
  )
}

export default function Login() {
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (auth.user) return <Navigate to={homeFor(auth)} replace />

  const submit = async (e, creds) => {
    e?.preventDefault()
    setLoading(true)
    try {
      const user = await auth.login(creds?.email ?? email, creds?.password ?? password)
      if (!creds) savePassword(email, password, user.full_name)
      toast.success(`Добро пожаловать, ${user.full_name.split(' ')[1] || user.full_name}!`)
      const from = location.state?.from?.pathname
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell>
      <LoginHeading />

      <div className="mt-8">
        <GoogleButton />
      </div>
      {/* name + autocomplete: Chrome / Google Password Manager and Safari / iCloud Keychain offer to save and fill the login */}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <Input icon={Mail} type="email" name="username" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@club.com" autoFocus />
        </Field>
        <Field label="Пароль">
          <Input icon={Lock} type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>
          Войти
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Ещё нет аккаунта?{' '}
        <Link to="/register?mode=home" className="font-semibold text-brand-600 hover:text-brand-700">
          Тренируюсь дома
        </Link>
        {' · '}
        <Link to="/register?mode=club" className="font-semibold text-brand-600 hover:text-brand-700">
          Открыть клуб
        </Link>
      </p>

      <div className="mt-8 border-t border-slate-100 pt-6 text-center">
        <p className="mb-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">Приложение GrandFit</p>
        <InstallApp compact />
      </div>

      <div className="mt-8 rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 p-4">
        <p className="text-xs font-semibold tracking-wide text-amber-700 uppercase">Тестовые аккаунты · вход в один клик</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {TEST_ACCOUNTS.map((d) => (
            <button
              type="button"
              key={d.email}
              disabled={loading}
              onClick={() => submit(null, { email: d.email, password: TEST_PASSWORD })}
              className="cursor-pointer rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:border-amber-400 hover:text-amber-800 disabled:opacity-50"
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {SHOW_DEMO && (
      <div className="mt-10 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Демо-доступ · пароль demo1234</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {DEMO.map((d) => (
            <button
              key={d.email}
              disabled={loading}
              onClick={() => submit(null, { email: d.email, password: 'demo1234' })}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:border-brand-300 hover:text-brand-700"
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
      )}
    </AuthShell>
  )
}
