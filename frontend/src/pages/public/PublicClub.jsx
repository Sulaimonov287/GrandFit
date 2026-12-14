import '@fontsource-variable/plus-jakarta-sans'
import { CheckCircle2, Clock, Mail, MapPin, Phone } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { Logo } from '@/components/layout/Logo'
import { Avatar, Button, Card, Field, Input, Select, Spinner, Textarea } from '@/components/ui'
import { TARIFF_KINDS } from '@/lib/constants'
import { fmtTime, humanDay, money, setCurrency } from '@/lib/format'

export default function PublicClub() {
  const { slug } = useParams()
  const { data, isLoading, isError } = useApi('public', `/public/clubs/${slug}`)
  const { data: schedule = [] } = useApi('public', `/public/clubs/${slug}/schedule`)
  const [form, setForm] = useState({ full_name: '', phone: '', direction_id: '', note: '' })
  const [sent, setSent] = useState(false)
  const trial = useApiMutation((b) => api.post(`/public/clubs/${slug}/trial`, b), { onSuccess: () => setSent(true) })

  if (isLoading) return <Spinner className="min-h-screen" />
  if (isError || !data) return <div className="flex min-h-screen items-center justify-center text-slate-500">Клуб не найден</div>
  setCurrency(data.club.currency)
  const dirById = Object.fromEntries(data.directions.map((d) => [d.id, d]))
  const byDay = schedule.reduce((acc, s) => {
    const key = s.start_at.slice(0, 10)
    ;(acc[key] ||= []).push(s)
    return acc
  }, {})

  return (
    <div className="min-h-screen bg-white">
      <section className="relative overflow-hidden bg-night-950 text-white">
        <div className="absolute -top-32 -right-20 size-[500px] rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-20 size-[400px] rounded-full bg-fuchsia-600/20 blur-3xl" />
        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6 sm:py-6">
          <Logo dark />
          <div className="flex shrink-0 items-center gap-3 text-[13px] font-medium whitespace-nowrap text-slate-300 sm:gap-4 sm:text-sm">
            <Link to="/clubs" className="hover:text-white">Все клубы</Link>
            <Link to={`/market?seller=${slug}`} className="hover:text-white">Магазин клуба →</Link>
          </div>
        </div>
        <div className="relative mx-auto max-w-6xl px-6 pt-10 pb-20">
          <div className="flex flex-wrap gap-2">
            {data.directions.map((d) => (
              <span key={d.id} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium">
                <span className="size-1.5 rounded-full" style={{ background: d.color }} /> {d.name}
              </span>
            ))}
          </div>
          <h1 className="font-display mt-6 max-w-3xl text-5xl font-extralight tracking-tight sm:text-7xl"><span className="text-gold font-bold">{data.club.name}</span></h1>
          <p className="mt-5 max-w-2xl text-lg font-light text-slate-400">{data.club.description}</p>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
            {data.club.phone && (
              <span className="flex items-center gap-2">
                <Phone className="size-4" /> {data.club.phone}
              </span>
            )}
            {data.club.email && (
              <span className="flex items-center gap-2">
                <Mail className="size-4" /> {data.club.email}
              </span>
            )}
          </div>
          <a href="#trial">
            <span className="mt-9 inline-flex bg-white px-8 py-4 text-[12px] font-bold tracking-[0.2em] text-night-950 uppercase transition hover:-translate-y-0.5">
              Записаться на пробную тренировку
            </span>
          </a>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-16 px-6 py-16">
        <section>
          <p className="eyebrow text-brand-600">Цены</p><h2 className="font-display mt-2 text-3xl font-bold text-slate-900">Абонементы</h2>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.tariffs.map((t) => (
              <Card key={t.id} className="p-6">
                <p className="text-xs font-semibold tracking-wide text-brand-600 uppercase">{TARIFF_KINDS[t.kind]}</p>
                <p className="mt-2 text-lg font-semibold text-slate-900">{t.name}</p>
                <p className="mt-3 text-3xl font-bold text-slate-900">{money(t.price)}</p>
                <p className="mt-2 text-sm text-slate-500">
                  {t.duration_days} дней · {t.visits_count ? `${t.visits_count} занятий` : 'безлимит'}
                </p>
              </Card>
            ))}
          </div>
        </section>

        <section>
          <p className="eyebrow text-brand-600">Расписание</p><h2 className="font-display mt-2 text-3xl font-bold text-slate-900">Занятия на неделю</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Object.entries(byDay).map(([day, list]) => (
              <Card key={day} className="p-5">
                <p className="font-semibold text-slate-900 capitalize">{humanDay(day)}</p>
                <div className="mt-3 space-y-2">
                  {list.map((s) => (
                    <div key={s.id} className="flex items-center gap-3 text-sm">
                      <Clock className="size-4 text-slate-400" />
                      <span className="w-12 font-semibold tabular-nums">{fmtTime(s.start_at)}</span>
                      <span className="size-2 rounded-full" style={{ background: dirById[s.direction_id]?.color }} />
                      <span className="truncate text-slate-700">{s.title}</span>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>

        {data.coaches.length > 0 && (
          <section>
            <p className="eyebrow text-brand-600">Команда</p><h2 className="font-display mt-2 text-3xl font-bold text-slate-900">Наши тренеры</h2>
            <div className="mt-6 grid grid-cols-2 gap-5 md:grid-cols-4">
              {data.coaches.map((c) => (
                <div key={c.id} className="text-center">
                  <Avatar name={c.full_name} src={c.photo_url} size="xl" className="mx-auto" />
                  <p className="mt-3 font-semibold text-slate-900">{c.full_name}</p>
                  <p className="text-sm text-slate-500">{c.specialization}</p>
                  <p className="text-xs text-slate-400">{c.experience_years} лет опыта</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="trial" className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-brand-600">Первое занятие</p><h2 className="font-display mt-2 text-3xl font-bold text-slate-900">Пробная тренировка</h2>
            <p className="mt-3 text-slate-600">Оставьте заявку — администратор свяжется с вами и подберёт удобное время.</p>
            <div className="mt-6 space-y-3">
              {data.branches.map((b) => (
                <div key={b.id} className="flex items-start gap-3 text-sm text-slate-600">
                  <MapPin className="mt-0.5 size-4 text-brand-600" />
                  <div>
                    <p className="font-medium text-slate-800">{b.name}</p>
                    <p>{b.address}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <Card className="p-6">
            {sent ? (
              <div className="flex flex-col items-center py-10 text-center">
                <CheckCircle2 className="size-14 text-emerald-500" />
                <p className="mt-4 text-lg font-semibold text-slate-900">Заявка отправлена!</p>
                <p className="mt-1 text-sm text-slate-500">Мы свяжемся с вами в ближайшее время.</p>
              </div>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  trial.mutate({ ...form, direction_id: form.direction_id ? Number(form.direction_id) : null, note: form.note || null })
                }}
              >
                <Field label="Имя" required>
                  <Input required minLength={2} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </Field>
                <Field label="Телефон" required>
                  <Input required minLength={5} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+992 …" />
                </Field>
                <Field label="Направление">
                  <Select value={form.direction_id} onChange={(e) => setForm({ ...form, direction_id: e.target.value })} placeholder="Любое" options={data.directions.map((d) => ({ value: d.id, label: d.name }))} />
                </Field>
                <Field label="Комментарий">
                  <Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                </Field>
                <Button type="submit" size="lg" className="w-full" loading={trial.isPending}>
                  Отправить заявку
                </Button>
              </form>
            )}
          </Card>
        </section>
      </div>
      <footer className="border-t border-slate-100 py-8 text-center text-xs text-slate-400">Работает на GrandFit</footer>
    </div>
  )
}
