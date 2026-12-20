import clsx from 'clsx'
import { ArrowRight, Briefcase, Building2, CalendarDays, CheckCircle2, Dumbbell, House, Lock, Mail, MapPin, Phone, User } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { CodeStep, useCodeGate, useEmailCheck } from '@/components/EmailCode'
import { EASE_OUT } from '@/components/motion'
import { Button, Field, Input, Select, Textarea } from '@/components/ui'
import { GoogleButton } from '@/auth/GoogleButton'
import { AuthShell } from './AuthShell'

const MODES = [
  { value: 'home', icon: House, title: 'Тренируюсь дома', text: 'Сразу, без клуба' },
  { value: 'club', icon: Building2, title: 'Открыть клуб', text: 'Заявка в GrandFit' },
  { value: 'coach', icon: Dumbbell, title: 'Я тренер', text: 'Заявка в клуб' },
]

/** Email that must be real: checked when the field is left, a code is sent to it before the account is created. */
function EmailField({ value, onChange, check, placeholder, autoComplete = 'email' }) {
  const error = check.suggestion ? (
    <>
      Похоже на опечатку. Вы имели в виду{' '}
      <button type="button" className="cursor-pointer font-semibold underline underline-offset-2" onClick={() => { onChange({ target: { value: check.suggestion } }); check.verify(check.suggestion) }}>
        {check.suggestion}
      </button>
      ?
    </>
  ) : check.error
  return (
    <Field label="Email" required error={error} hint={check.checking ? 'Проверяем адрес…' : 'Пришлём на него код подтверждения'}>
      <Input
        icon={Mail}
        type="email"
        name="email"
        required
        value={value}
        onChange={onChange}
        onBlur={check.onBlur}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={!!check.error}
        className={check.error ? 'border-rose-400 focus:border-rose-500' : undefined}
      />
    </Field>
  )
}

/** Submit through the email gate: check the address, send the code (if mail delivery is on), then `finish(code)`. */
function useGatedSubmit(email, finish) {
  const check = useEmailCheck(email)
  const gate = useCodeGate()
  const [loading, setLoading] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (!(await check.verify())) return
    setLoading(true)
    try {
      await gate.start(email.trim(), finish)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }
  return { check, gate, loading, submit }
}

const GOALS = ['Похудеть', 'Набрать мышечную массу', 'Поддерживать форму', 'Стать сильнее', 'Стать выносливее']

/** «Тренируюсь дома»: own account right away, then plans, «Мой день» and the AI coach. */
function HomeForm() {
  const { registerHome } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', gender: '', birth_date: '', goal: '' })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const finish = async (code) => {
    const user = await registerHome({
      ...form, email: form.email.trim(), gender: form.gender || null, birth_date: form.birth_date || null, goal: form.goal || null, email_code: code,
    })
    toast.success(`Аккаунт создан, ${user.full_name.split(' ')[0]}! Начнём с плана.`)
    navigate('/ai-coach', { replace: true })
  }
  const { check, gate, loading, submit } = useGatedSubmit(form.email, finish)

  if (gate.sent) return <CodeStep {...gate.stepProps(finish)} submitLabel="Создать аккаунт" />

  return (
    <>
    {/* one tap with Google: no password, no email code — Google has already confirmed the address */}
    <GoogleButton text="signup_with" onSignedIn={() => navigate('/ai-coach', { replace: true })} />
    <form onSubmit={submit} className="space-y-4">
      <Field label="Ваше имя" required>
        <Input icon={User} required minLength={2} value={form.full_name} onChange={set('full_name')} placeholder="Имя Фамилия" autoComplete="name" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EmailField value={form.email} onChange={set('email')} check={check} placeholder="you@mail.com" />
        <Field label="Пароль" required hint="Не короче 6 символов">
          <Input icon={Lock} type="password" required minLength={6} value={form.password} onChange={set('password')} placeholder="••••••" autoComplete="new-password" />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Пол" hint="Для расчёта калорий">
          <div className="grid grid-cols-2 gap-2">
            {[['male', 'Мужской'], ['female', 'Женский']].map(([v, label]) => (
              <button key={v} type="button" onClick={() => setForm((f) => ({ ...f, gender: f.gender === v ? '' : v }))}
                className={clsx('h-11 cursor-pointer rounded-xl border text-sm font-medium transition', form.gender === v ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
                {label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Дата рождения">
          <Input icon={CalendarDays} type="date" value={form.birth_date} onChange={set('birth_date')} max={new Date().toISOString().slice(0, 10)} />
        </Field>
      </div>
      <Field label="Ваша цель">
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <button key={g} type="button" onClick={() => setForm((f) => ({ ...f, goal: f.goal === g ? '' : g }))}
              className={clsx('cursor-pointer rounded-full border px-3 py-1.5 text-[13px] font-medium transition', form.goal === g ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}>
              {g}
            </button>
          ))}
        </div>
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>
        Создать аккаунт
      </Button>
      <p className="text-center text-xs text-slate-500">Дальше AI-тренер составит программу тренировок дома и план питания под вашу цель.</p>
    </form>
    </>
  )
}

function ClubForm({ onDone }) {
  const { registerClub } = useAuth()
  const [form, setForm] = useState({ club_name: '', city: '', sports: '', full_name: '', email: '', phone: '', password: '', message: '' })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const finish = async (code) => {
    const data = await registerClub({
      ...form, email: form.email.trim(), phone: form.phone || null, city: form.city || null, sports: form.sports || null, message: form.message || null, email_code: code,
    })
    onDone({ kind: 'club', club: data.club, email: data.email })
  }
  const { check, gate, loading, submit } = useGatedSubmit(form.email, finish)

  if (gate.sent) return <CodeStep {...gate.stepProps(finish)} submitLabel="Отправить заявку" />

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Название клуба" required>
        <Input icon={Building2} required minLength={2} value={form.club_name} onChange={set('club_name')} placeholder="Champion Boxing Club" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Город">
          <Input icon={MapPin} value={form.city} onChange={set('city')} placeholder="Душанбе" />
        </Field>
        <Field label="Виды спорта">
          <Input icon={Dumbbell} value={form.sports} onChange={set('sports')} placeholder="Бокс, фитнес" />
        </Field>
      </div>
      <Field label="Ваше имя" required>
        <Input icon={User} required minLength={2} value={form.full_name} onChange={set('full_name')} placeholder="Фамилия Имя" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EmailField value={form.email} onChange={set('email')} check={check} placeholder="owner@club.com" />
        <Field label="Телефон">
          <Input icon={Phone} value={form.phone} onChange={set('phone')} placeholder="+992 …" />
        </Field>
      </div>
      <Field label="Пароль" required hint="Войти можно после одобрения заявки">
        <Input icon={Lock} type="password" required minLength={6} value={form.password} onChange={set('password')} placeholder="••••••••" autoComplete="new-password" />
      </Field>
      <Field label="О клубе">
        <Textarea rows={2} value={form.message} onChange={set('message')} placeholder="Адрес, сколько спортсменов, есть ли уже зал…" />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>
        Отправить заявку
      </Button>
    </form>
  )
}

function CoachForm({ onDone }) {
  const { data: clubs = [] } = useApi('clubs-directory', '/public/clubs-directory')
  const [form, setForm] = useState({ club_slug: '', direction_id: '', full_name: '', email: '', phone: '', password: '', specialization: '', experience_years: '', message: '' })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const club = clubs.find((c) => c.slug === form.club_slug)

  const finish = async (code) => {
    const { data } = await api.post('/public/coach-applications', {
      ...form,
      email: form.email.trim(),
      direction_id: form.direction_id ? Number(form.direction_id) : null,
      experience_years: Number(form.experience_years || 0),
      phone: form.phone || null,
      specialization: form.specialization || null,
      message: form.message || null,
      email_code: code,
    })
    onDone({ kind: 'coach', club: data.club, email: form.email.trim() })
  }
  const { check, gate, loading, submit } = useGatedSubmit(form.email, finish)

  if (gate.sent) return <CodeStep {...gate.stepProps(finish)} submitLabel="Отправить заявку" />

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Клуб" required>
          <Select required value={form.club_slug} onChange={(e) => setForm((f) => ({ ...f, club_slug: e.target.value, direction_id: '' }))} placeholder="Выберите клуб" options={clubs.map((c) => ({ value: c.slug, label: c.name }))} />
        </Field>
        <Field label="Направление">
          <Select value={form.direction_id} onChange={set('direction_id')} placeholder={club ? 'Любое' : 'Сначала клуб'} disabled={!club} options={(club?.directions || []).map((d) => ({ value: d.id, label: d.name }))} />
        </Field>
      </div>
      <Field label="ФИО" required>
        <Input icon={User} required minLength={2} value={form.full_name} onChange={set('full_name')} placeholder="Фамилия Имя" />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <EmailField value={form.email} onChange={set('email')} check={check} placeholder="coach@mail.com" />
        <Field label="Телефон">
          <Input icon={Phone} value={form.phone} onChange={set('phone')} placeholder="+992 …" />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Field label="Специализация" className="col-span-2">
          <Input icon={Briefcase} value={form.specialization} onChange={set('specialization')} placeholder="Бокс, КМС" />
        </Field>
        <Field label="Стаж, лет">
          <Input type="number" min={0} value={form.experience_years} onChange={set('experience_years')} placeholder="0" />
        </Field>
      </div>
      <Field label="Пароль" required hint="Войти можно после одобрения заявки">
        <Input icon={Lock} type="password" required minLength={6} value={form.password} onChange={set('password')} placeholder="••••••••" autoComplete="new-password" />
      </Field>
      <Field label="Сообщение администратору">
        <Textarea rows={2} value={form.message} onChange={set('message')} placeholder="Опыт, какие группы хотите вести…" />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>
        Отправить заявку
      </Button>
    </form>
  )
}

function Sent({ info }) {
  const club = info.kind === 'club'
  const steps = club ? ['Заявка отправлена', 'Администрация GrandFit проверяет', 'Вход и 14 дней бесплатно'] : ['Заявка отправлена', 'Администратор проверяет', 'Вход и личная группа']
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: EASE_OUT }} className="text-center">
      <motion.div
        initial={{ scale: 0, rotate: -30 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
        className="mx-auto flex size-20 items-center justify-center rounded-full bg-emerald-50"
      >
        <CheckCircle2 className="size-11 text-emerald-500" strokeWidth={1.75} />
      </motion.div>
      <h2 className="font-display mt-6 text-2xl font-extrabold tracking-tight text-slate-900">Заявка отправлена</h2>
      {club ? (
        <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
          Заявка на открытие клуба <b className="text-slate-800">«{info.club}»</b> отправлена администрации GrandFit. После одобрения вы сможете войти с email{' '}
          <b className="text-slate-800">{info.email}</b> — и сразу начнётся пробный период.
        </p>
      ) : (
        <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
          Администратор клуба <b className="text-slate-800">«{info.club}»</b> получил уведомление. После одобрения вы сможете войти с email{' '}
          <b className="text-slate-800">{info.email}</b> — и у вас сразу появится своя группа.
        </p>
      )}
      <ol className="mx-auto mt-6 max-w-xs space-y-2.5 text-left text-sm text-slate-600">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span className={clsx('flex size-6 items-center justify-center rounded-full text-xs font-bold', i === 0 ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500')}>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <Link to="/login" className="mt-8 inline-block">
        <Button variant="secondary">На страницу входа</Button>
      </Link>
    </motion.div>
  )
}

export default function Register() {
  const [params] = useSearchParams()
  const [mode, setMode] = useState(() => (MODES.some((m) => m.value === params.get('mode')) ? params.get('mode') : 'home'))
  const [sent, setSent] = useState(null)

  return (
    <AuthShell>
      {sent ? (
        <Sent info={sent} />
      ) : (
        <>
          <h1 className="font-display text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-slate-900">Регистрация</h1>
          <p className="mt-1.5 text-sm text-slate-500">Тренируетесь сами — аккаунт откроется сразу. Клубы и тренеры подключаются по заявке, а спортсменов клуба регистрирует тренер.</p>

          <div className="mt-6 grid grid-cols-3 gap-2">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMode(m.value)}
                className={clsx(
                  'relative flex cursor-pointer flex-col items-start justify-start rounded-2xl border p-3 text-left transition-colors sm:p-3.5',
                  mode === m.value ? 'border-slate-900 text-slate-900' : 'border-slate-200 text-slate-600 hover:border-slate-300',
                )}
              >
                {mode === m.value && <motion.span layoutId="reg-mode" className="absolute inset-0 rounded-2xl bg-slate-50 ring-1 ring-slate-900" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                <m.icon className="relative size-5" />
                <p className="relative mt-2 text-[13px] leading-tight font-semibold sm:text-sm">{m.title}</p>
                <p className="relative mt-0.5 text-[11px] leading-tight text-slate-500 sm:text-xs">{m.text}</p>
              </button>
            ))}
          </div>

          <div className="mt-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={mode} initial={{ opacity: 0, x: mode === 'home' ? -16 : 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE_OUT }}>
                {mode === 'home' ? <HomeForm /> : mode === 'club' ? <ClubForm onDone={setSent} /> : <CoachForm onDone={setSent} />}
              </motion.div>
            </AnimatePresence>
          </div>

          <p className="mt-6 text-center text-sm text-slate-500">
            Уже есть аккаунт?{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
              Войти
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  )
}
