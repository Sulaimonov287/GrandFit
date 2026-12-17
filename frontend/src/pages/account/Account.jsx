/**
 * «Мой профиль» — for every role: personal data, a confirmed email (and changing it), which
 * notifications come where (in the app live, push to the device, email by category), password.
 */
import clsx from 'clsx'
import { AlertTriangle, BadgeCheck, Bell, KeyRound, Lock, Mail, MailCheck, Phone, Save, User, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { EmailCodeModal, useConfirmEmail, useEmailCheck } from '@/components/EmailCode'
import { Avatar, Badge, Button, Card, Field, Input, PageHeader, Skeleton, Switch } from '@/components/ui'
import { ROLES } from '@/lib/constants'
import { PushSwitch } from '@/pwa/push'

function Section({ icon: Icon, title, description, action, children, id }) {
  return (
    <Card id={id} className="scroll-mt-24 p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Icon className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </Card>
  )
}

function EmailSection({ status, reload }) {
  const { user } = useAuth()
  const confirm = useConfirmEmail()
  const [changing, setChanging] = useState(false)
  const [form, setForm] = useState({ new_email: '', password: '' })
  const [changeSent, setChangeSent] = useState(null)
  const [busy, setBusy] = useState(false)
  const check = useEmailCheck(form.new_email)

  const sendChange = async () => (await api.post('/auth/email/change', { ...form, new_email: form.new_email.trim() })).data
  const requestChange = async (e) => {
    e.preventDefault()
    if (!(await check.verify())) return
    setBusy(true)
    try {
      setChangeSent(await sendChange())
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const verified = user?.email_verified
  return (
    <Section
      id="email"
      icon={Mail}
      title="Электронная почта"
      description="На неё приходят уведомления и письма для входа. Мы отправляем письма только на подтверждённый адрес."
    >
      <div className={clsx('flex flex-wrap items-center gap-3 rounded-xl border p-4', verified ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/60')}>
        {verified ? <BadgeCheck className="size-5 shrink-0 text-emerald-600" /> : <AlertTriangle className="size-5 shrink-0 text-amber-600" />}
        <div className="min-w-[12rem] flex-1">
          <p className="font-medium break-all text-slate-900">{user?.email}</p>
          <p className={clsx('text-xs', verified ? 'text-emerald-700' : 'text-amber-800')}>
            {verified ? 'Подтверждена' : status?.mail_ready === false ? 'Не подтверждена — подтвердить можно будет, когда на платформе включат отправку писем' : 'Не подтверждена — письма на неё не приходят'}
          </p>
        </div>
        {!verified && status?.mail_ready !== false && (
          <Button size="sm" icon={MailCheck} className="w-full sm:w-auto" loading={confirm.sending} onClick={confirm.start}>
            Подтвердить
          </Button>
        )}
      </div>

      {!changing ? (
        <button type="button" onClick={() => setChanging(true)} className="mt-3 cursor-pointer text-sm font-medium text-brand-600 hover:text-brand-700">
          Сменить почту
        </button>
      ) : (
        <form onSubmit={requestChange} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Новая почта" required error={check.error} hint={check.checking ? 'Проверяем адрес…' : 'Пришлём на неё код'}>
            <Input icon={Mail} type="email" required value={form.new_email} onBlur={check.onBlur} onChange={(e) => setForm((f) => ({ ...f, new_email: e.target.value }))} placeholder="new@mail.com" autoComplete="email" />
          </Field>
          <Field label="Текущий пароль" required hint="Для безопасности">
            <Input icon={Lock} type="password" required value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} autoComplete="current-password" />
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={busy} disabled={status?.mail_ready === false}>Получить код</Button>
            <Button type="button" variant="secondary" onClick={() => setChanging(false)}>Отмена</Button>
          </div>
          {status?.mail_ready === false && <p className="text-xs text-slate-500 sm:col-span-2">Смена почты станет доступна, когда на платформе включат отправку писем.</p>}
        </form>
      )}

      <EmailCodeModal open={!!confirm.sent} sent={confirm.sent && { ...confirm.sent, email: confirm.sent.email || status?.masked }} onClose={confirm.close} onResend={async () => (await api.post('/auth/email/send-code')).data} onConfirmed={reload} />
      <EmailCodeModal
        open={!!changeSent}
        sent={changeSent}
        onClose={() => setChangeSent(null)}
        onResend={sendChange}
        onConfirmed={() => {
          setChanging(false)
          setForm({ new_email: '', password: '' })
          reload()
        }}
      />
    </Section>
  )
}

function NotificationsSection() {
  const { user } = useAuth()
  const { data, isLoading } = useApi('notification-prefs', '/auth/notification-prefs')
  const save = useApiMutation((email) => api.put('/auth/notification-prefs', { email }), { invalidate: ['notification-prefs'], success: 'Сохранено' })
  const verified = user?.email_verified

  return (
    <Section id="notifications" icon={Bell} title="Уведомления" description="Что и куда приходит. В приложении уведомления появляются мгновенно — как SMS.">
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5">
          <Zap className="size-4 shrink-0 text-brand-600" />
          <div className="min-w-0 flex-1 text-[13px] leading-tight">
            <p className="font-medium text-slate-800">В приложении</p>
            <p className="text-slate-500">Всегда включены: колокольчик и всплывающее сообщение сразу</p>
          </div>
          <Badge tone="green">Вкл.</Badge>
        </div>
        <PushSwitch />
      </div>

      <p className="mt-5 text-sm font-semibold text-slate-900">На почту</p>
      {!verified && <p className="mt-1 text-xs text-amber-700">Подтвердите почту выше — до этого письма не отправляются.</p>}
      <div className={clsx('mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200', !verified && 'opacity-60')}>
        {isLoading && <Skeleton className="m-4 h-24" />}
        {data?.categories.map((c) => (
          <label key={c.key} className="flex cursor-pointer items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-800">{c.title}</p>
              <p className="text-xs text-slate-500">{c.description}</p>
            </div>
            <Switch checked={c.email} onChange={(v) => save.mutate({ [c.key]: v })} />
          </label>
        ))}
      </div>
    </Section>
  )
}

function PasswordSection() {
  const [form, setForm] = useState({ current_password: '', new_password: '', repeat: '' })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = useApiMutation((body) => api.post('/auth/change-password', body), {
    success: 'Пароль изменён',
    onSuccess: () => setForm({ current_password: '', new_password: '', repeat: '' }),
  })
  const mismatch = form.repeat && form.repeat !== form.new_password
  return (
    <Section icon={KeyRound} title="Пароль">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!mismatch) save.mutate({ current_password: form.current_password, new_password: form.new_password })
        }}
        className="grid gap-4 sm:grid-cols-3"
      >
        <Field label="Текущий пароль" required>
          <Input icon={Lock} type="password" required value={form.current_password} onChange={set('current_password')} autoComplete="current-password" />
        </Field>
        <Field label="Новый пароль" required hint="Не короче 6 символов">
          <Input icon={Lock} type="password" required minLength={6} value={form.new_password} onChange={set('new_password')} autoComplete="new-password" />
        </Field>
        <Field label="Повторите" required error={mismatch ? 'Пароли не совпадают' : null}>
          <Input icon={Lock} type="password" required value={form.repeat} onChange={set('repeat')} autoComplete="new-password" />
        </Field>
        <div className="sm:col-span-3">
          <Button type="submit" loading={save.isPending} disabled={!!mismatch}>Сменить пароль</Button>
        </div>
      </form>
    </Section>
  )
}

function ProfileSection() {
  const { user, refresh } = useAuth()
  const [form, setForm] = useState({ full_name: user?.full_name || '', phone: user?.phone || '' })
  const dirty = form.full_name !== (user?.full_name || '') || form.phone !== (user?.phone || '')
  const save = useApiMutation((body) => api.patch('/auth/me', body), { success: 'Сохранено', onSuccess: () => refresh() })
  return (
    <Section icon={User} title="Личные данные">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ full_name: form.full_name.trim(), phone: form.phone.trim() || null })
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <Field label="Имя" required>
          <Input icon={User} required minLength={2} value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} autoComplete="name" />
        </Field>
        <Field label="Телефон">
          <Input icon={Phone} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+992 …" autoComplete="tel" />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" icon={Save} loading={save.isPending} disabled={!dirty}>Сохранить</Button>
        </div>
      </form>
    </Section>
  )
}

export default function Account() {
  const { user, role } = useAuth()
  const { data: status, refetch } = useApi('email-status', '/auth/email')

  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 150)
  }, [])

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Мой профиль" description="Данные аккаунта, почта и уведомления" />
      <Card className="flex items-center gap-4 p-5">
        <Avatar name={user?.full_name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold text-slate-900">{user?.full_name}</p>
          <p className="truncate text-sm text-slate-500">{ROLES[role]} · {user?.email}</p>
        </div>
        {user?.email_verified && (
          <Badge tone="green" className="hidden sm:inline-flex">
            <BadgeCheck className="mr-1 size-3.5" /> Почта подтверждена
          </Badge>
        )}
      </Card>
      <ProfileSection key={user?.id} />
      <EmailSection status={status} reload={refetch} />
      <NotificationsSection />
      <PasswordSection />
    </div>
  )
}
