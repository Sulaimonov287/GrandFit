import { Award, Building2, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { GuestNote, PublicHeader } from '@/components/layout/PublicHeader'
import { Avatar, Card, EmptyState, SearchInput, Select, Skeleton } from '@/components/ui'
import { pluralize } from '@/lib/format'
import { DirectionChips } from './Clubs'

/** All coaches of all clubs — open to everyone, view only, no private contacts. */
export default function Coaches() {
  const [q, setQ] = useState('')
  const [club, setClub] = useState('')
  const { data: coaches = [], isLoading } = useApi('public', '/public/coaches', { q: q || undefined, club: club || undefined })
  const { data: clubs = [] } = useApi('public', '/public/clubs')

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">Тренеры</h1>
        <p className="mt-2 text-slate-500">Тренеры всех клубов GrandFit: специализация, опыт, направления.</p>
        <div className="mt-5 space-y-3">
          <GuestNote>Вы смотрите как гость. Чтобы записаться к тренеру или написать ему, войдите в аккаунт.</GuestNote>
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchInput value={q} onChange={setQ} placeholder="Имя или специализация" className="sm:max-w-md sm:flex-1" />
            <div className="sm:w-64">
              <Select value={club} onChange={(e) => setClub(e.target.value)} placeholder="Все клубы" options={clubs.map((c) => ({ value: c.slug, label: c.name }))} />
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}
          {coaches.map((c) => (
            <Card key={c.id} className="flex flex-col p-5">
              <div className="flex items-center gap-3">
                <Avatar name={c.full_name} src={c.photo_url} size="lg" />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{c.full_name}</p>
                  {c.specialization && <p className="truncate text-sm text-slate-500">{c.specialization}</p>}
                </div>
              </div>
              {c.bio && <p className="mt-3 line-clamp-3 text-sm text-slate-600">{c.bio}</p>}
              {c.directions.length > 0 && <div className="mt-3"><DirectionChips items={c.directions} /></div>}
              <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm">
                <span className="flex items-center gap-1 text-slate-500">
                  <Award className="size-4" /> {c.experience_years ? `${c.experience_years} ${pluralize(c.experience_years, ['год', 'года', 'лет'])} опыта` : 'Опыт не указан'}
                </span>
                <Link to={`/c/${c.club.slug}`} className="flex min-w-0 items-center gap-1 font-medium text-brand-600 hover:underline">
                  <Building2 className="size-4 shrink-0" /> <span className="truncate">{c.club.name}</span>
                </Link>
              </div>
            </Card>
          ))}
        </div>
        {!isLoading && coaches.length === 0 && <EmptyState icon={UserRound} title="Тренеры не найдены" description="Попробуйте другое имя или клуб" />}
      </main>
    </div>
  )
}
