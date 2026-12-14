import { ArrowRight, Building2, MapPin, Users, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { GuestNote, PublicHeader } from '@/components/layout/PublicHeader'
import { Card, EmptyState, SearchInput, Skeleton, ScrollRow } from '@/components/ui'
import { pluralize } from '@/lib/format'

const fmt = (v, cur) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(v)} ${cur}`

function DirectionChips({ items, max = 4 }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.slice(0, max).map((d) => (
        <span key={d.name} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          <span className="size-1.5 rounded-full" style={{ background: d.color }} /> {d.name}
        </span>
      ))}
      {items.length > max && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">+{items.length - max}</span>}
    </div>
  )
}

export { DirectionChips }

/** Directory of all clubs on the platform — open to everyone, view only. */
export default function Clubs() {
  const [q, setQ] = useState('')
  const [dir, setDir] = useState('')
  const { data: clubs = [], isLoading } = useApi('public', '/public/clubs', { q: q || undefined })
  const directions = [...new Set(clubs.flatMap((c) => c.directions.map((d) => d.name)))].sort()
  const shown = dir ? clubs.filter((c) => c.directions.some((d) => d.name === dir)) : clubs

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Спортивные клубы</h1>
        <p className="mt-2 text-slate-500">Все клубы GrandFit: направления, тренеры, цены. Откройте клуб, чтобы увидеть расписание.</p>
        <div className="mt-5 space-y-3">
          <GuestNote>Вы смотрите как гость. Записаться, купить или написать тренеру можно после входа.</GuestNote>
          <SearchInput value={q} onChange={setQ} placeholder="Название клуба" className="max-w-md" />
          {directions.length > 1 && (
            <ScrollRow className="flex gap-2 pb-1">
              {['', ...directions].map((d) => (
                <button key={d || 'all'} onClick={() => setDir(d)} className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${dir === d ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}>
                  {d || 'Все направления'}
                </button>
              ))}
            </ScrollRow>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}
          {shown.map((c) => (
            <Link key={c.slug} to={`/c/${c.slug}`} className="group">
              <Card className="flex h-full flex-col p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
                <div className="flex items-center gap-3">
                  {c.logo_url ? (
                    <img src={c.logo_url} alt="" className="size-12 rounded-xl object-cover" />
                  ) : (
                    <div className="flex size-12 items-center justify-center rounded-xl bg-night-950 text-lg font-bold text-amber-300">{c.name[0]}</div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-slate-900">{c.name}</p>
                    {c.addresses[0] && <p className="flex items-center gap-1 truncate text-xs text-slate-500"><MapPin className="size-3.5 shrink-0" /> {c.addresses[0]}</p>}
                  </div>
                </div>
                {c.description && <p className="mt-3 line-clamp-2 text-sm text-slate-600">{c.description}</p>}
                <div className="mt-3"><DirectionChips items={c.directions} /></div>
                <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm">
                  <div className="flex gap-3 text-slate-500">
                    <span className="flex items-center gap-1"><UserRound className="size-4" /> {c.coaches_count} {pluralize(c.coaches_count, ['тренер', 'тренера', 'тренеров'])}</span>
                    <span className="flex items-center gap-1"><Users className="size-4" /> {c.athletes_count}</span>
                  </div>
                  {c.price_from != null && <span className="font-semibold text-slate-900">от {fmt(c.price_from, c.currency)}</span>}
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-600">Открыть клуб <ArrowRight className="size-4 transition group-hover:translate-x-0.5" /></span>
              </Card>
            </Link>
          ))}
        </div>
        {!isLoading && shown.length === 0 && <EmptyState icon={Building2} title="Клубы не найдены" description="Попробуйте другое название или направление" />}
      </main>
    </div>
  )
}
