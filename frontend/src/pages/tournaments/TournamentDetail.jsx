import clsx from 'clsx'
import { ArrowLeft, Crown, RotateCcw, Shuffle, Trash2, Trophy, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, EmptyState, Field, Input, Modal, Select, Spinner, StatusBadge } from '@/components/ui'
import { TOURNAMENT_FORMATS, TOURNAMENT_STATUS } from '@/lib/constants'
import { fmtDate } from '@/lib/format'

function roundName(round, total) {
  const left = total - round
  if (left === 0) return 'Финал'
  if (left === 1) return 'Полуфинал'
  if (left === 2) return '1/4 финала'
  return `Раунд ${round}`
}

function MatchCard({ m, names, onClick, editable }) {
  const row = (pid, score) => {
    const won = m.winner_id && m.winner_id === pid
    return (
      <div className={clsx('flex items-center justify-between gap-2 px-3 py-2', won && 'bg-emerald-50/70')}>
        <span className={clsx('truncate text-[13px]', pid ? (won ? 'font-semibold text-slate-900' : 'text-slate-700') : 'text-slate-300 italic')}>
          {pid ? names[pid] : m.is_bye ? 'bye' : 'ожидается'}
        </span>
        <span className={clsx('text-sm tabular-nums', won ? 'font-bold text-emerald-700' : 'text-slate-500')}>{score ?? ''}</span>
      </div>
    )
  }
  const playable = editable && m.p1_id && m.p2_id && !m.is_bye
  return (
    <button
      disabled={!playable}
      onClick={() => playable && onClick(m)}
      className={clsx(
        'w-56 divide-y divide-slate-100 overflow-hidden rounded-xl border bg-white text-left shadow-card transition',
        playable ? 'cursor-pointer border-slate-200 hover:border-brand-300 hover:shadow-pop' : 'border-slate-100',
        m.is_bye && 'opacity-60',
      )}
    >
      {row(m.p1_id, m.score1)}
      {row(m.p2_id, m.score2)}
    </button>
  )
}

function Bracket({ t, names, onMatch, editable }) {
  const rounds = [...new Set(t.matches.map((m) => m.round))].sort((a, b) => a - b)
  const total = rounds.length
  const final = t.matches.find((m) => m.round === total)
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-10 p-5">
        {rounds.map((r) => {
          const ms = t.matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position)
          return (
            <div key={r} className="flex flex-col">
              <p className="mb-3 text-center text-xs font-semibold tracking-wide text-slate-500 uppercase">{roundName(r, total)}</p>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {ms.map((m) => (
                  <MatchCard key={m.id} m={m} names={names} onClick={onMatch} editable={editable} />
                ))}
              </div>
            </div>
          )
        })}
        {final?.winner_id && (
          <div className="flex flex-col justify-center">
            <div className="flex w-48 flex-col items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 p-5 text-center text-white shadow-lg shadow-amber-500/30">
              <Crown className="size-8" />
              <p className="mt-2 text-xs font-medium tracking-wide uppercase opacity-90">Чемпион</p>
              <p className="mt-0.5 font-bold">{names[final.winner_id]}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function TournamentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const refs = useRefs()
  const { isStaff } = useAuth()
  const [match, setMatch] = useState(null)
  const [score, setScore] = useState({ score1: '', score2: '', winner_id: '', referee: '' })
  const [addOpen, setAddOpen] = useState(false)
  const [participant, setParticipant] = useState({ mode: 'athlete', athlete_id: '', group_id: '', name: '', seed: '' })
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data: t, isLoading } = useApi('tournaments', `/tournaments/${id}`)
  const { data: standings = [] } = useApi('tournaments', `/tournaments/${id}/standings`, null, { enabled: !!t?.matches.length })
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: addOpen && isStaff })

  const inv = ['tournaments']
  const generate = useApiMutation(() => api.post(`/tournaments/${id}/generate`), { invalidate: inv, success: 'Сетка сгенерирована' })
  const reset = useApiMutation(() => api.post(`/tournaments/${id}/reset`), { invalidate: inv, success: 'Сетка сброшена' })
  const remove = useApiMutation(() => api.delete(`/tournaments/${id}`), { invalidate: inv, success: 'Турнир удалён', onSuccess: () => navigate('/tournaments') })
  const addP = useApiMutation((b) => api.post(`/tournaments/${id}/participants`, b), {
    invalidate: inv,
    success: 'Участник добавлен',
    onSuccess: () => setParticipant((p) => ({ ...p, athlete_id: '', group_id: '', name: '', seed: '' })),
  })
  const delP = useApiMutation((pid) => api.delete(`/tournaments/${id}/participants/${pid}`), { invalidate: inv })
  const saveScore = useApiMutation((b) => api.put(`/tournaments/${id}/matches/${match.id}`, b), {
    invalidate: inv,
    success: 'Результат сохранён',
    onSuccess: () => setMatch(null),
  })

  if (isLoading || !t) return <Spinner />
  const names = Object.fromEntries(t.participants.map((p) => [p.id, p.name]))
  const editable = isStaff && t.status !== 'draft'

  const openMatch = (m) => {
    setMatch(m)
    setScore({ score1: m.score1 ?? '', score2: m.score2 ?? '', winner_id: m.winner_id ?? '', referee: m.referee ?? '' })
  }

  const submitParticipant = (e) => {
    e.preventDefault()
    const p = participant
    addP.mutate({
      athlete_id: p.mode === 'athlete' && p.athlete_id ? Number(p.athlete_id) : null,
      group_id: p.mode === 'team' && p.group_id ? Number(p.group_id) : null,
      name: p.mode === 'custom' ? p.name : null,
      seed: p.seed ? Number(p.seed) : 0,
    })
  }

  const rrRounds = [...new Set(t.matches.map((m) => m.round))].sort((a, b) => a - b)

  return (
    <div className="space-y-6">
      <button onClick={() => navigate('/tournaments')} className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Все турниры
      </button>
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge map={TOURNAMENT_STATUS} value={t.status} />
            <Badge tone="violet">{TOURNAMENT_FORMATS[t.format]}</Badge>
            {refs.directionById[t.direction_id] && <Badge>{refs.directionById[t.direction_id].name}</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{t.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {t.start_date && fmtDate(t.start_date)} {t.location && `· ${t.location}`}
          </p>
        </div>
        {isStaff && (
          <div className="flex flex-wrap gap-2">
            {t.status === 'draft' && (
              <Button variant="secondary" icon={UserPlus} onClick={() => setAddOpen(true)}>
                Участники
              </Button>
            )}
            {t.matches.length > 0 && (
              <Button variant="secondary" icon={RotateCcw} loading={reset.isPending} onClick={() => reset.mutate()}>
                Сбросить
              </Button>
            )}
            <Button variant="danger-ghost" icon={Trash2} onClick={() => setConfirmDelete(true)} />
            {t.status === 'draft' && (
              <Button icon={Shuffle} loading={generate.isPending} disabled={t.participants.length < 2} onClick={() => generate.mutate()}>
                Сгенерировать сетку
              </Button>
            )}
          </div>
        )}
      </div>

      {t.matches.length === 0 ? (
        <Card>
          <CardHeader title={`Участники (${t.participants.length})`} />
          {t.participants.length === 0 ? (
            <EmptyState icon={Trophy} title="Добавьте участников" description="Минимум 2 участника для генерации сетки" />
          ) : (
            <div className="grid grid-cols-1 gap-2 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
              {t.participants.map((p) => (
                <div key={p.id} className="group flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                  <span className="flex size-7 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{p.seed || '—'}</span>
                  <span className="flex-1 truncate text-sm font-medium text-slate-800">{p.name}</span>
                  {isStaff && (
                    <button onClick={() => delP.mutate(p.id)} className="cursor-pointer text-slate-300 opacity-0 group-hover:opacity-100 hover:text-rose-600">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : t.format === 'single_elimination' ? (
        <Card>
          <CardHeader title="Турнирная сетка" description={isStaff ? 'Нажмите на матч, чтобы внести результат' : ''} />
          <Bracket t={t} names={names} onMatch={openMatch} editable={editable} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
          <Card className="xl:col-span-3">
            <CardHeader title="Турнирная таблица" />
            <DataTable
              rows={standings.map((s, i) => ({ ...s, id: s.participant.id, place: i + 1 }))}
              columns={[
                { key: 'place', header: '#', mobileLabel: 'Место', render: (r) => <span className={clsx('font-bold', r.place === 1 ? 'text-amber-600' : 'text-slate-500')}>{r.place}</span> },
                { key: 'name', header: 'Участник', mobilePrimary: true, render: (r) => <span className="font-medium text-slate-900">{r.participant.name}</span> },
                { key: 'played', header: 'И', mobileLabel: 'Игры', align: 'right' },
                { key: 'wins', header: 'В', mobileLabel: 'Победы', align: 'right' },
                { key: 'draws', header: 'Н', mobileLabel: 'Ничьи', align: 'right' },
                { key: 'losses', header: 'П', mobileLabel: 'Поражения', align: 'right' },
                { key: 'diff', header: 'Мячи', mobileLabel: 'Забито : пропущено', align: 'right', render: (r) => `${r.scored}:${r.conceded}` },
                { key: 'points', header: 'О', mobileLabel: 'Очки', align: 'right', render: (r) => <b className="text-slate-900">{r.points}</b> },
              ]}
            />
          </Card>
          <Card className="xl:col-span-2">
            <CardHeader title="Матчи" />
            <div className="space-y-4 px-5 pb-5">
              {rrRounds.map((r) => (
                <div key={r}>
                  <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Тур {r}</p>
                  <div className="space-y-2">
                    {t.matches
                      .filter((m) => m.round === r)
                      .map((m) => (
                        <button
                          key={m.id}
                          disabled={!editable}
                          onClick={() => openMatch(m)}
                          className={clsx(
                            'flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm transition',
                            editable && 'cursor-pointer hover:border-brand-300',
                          )}
                        >
                          <span className={clsx('flex-1 truncate text-right', m.winner_id === m.p1_id && 'font-semibold')}>{names[m.p1_id]}</span>
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-800 tabular-nums">
                            {m.score1 ?? '–'} : {m.score2 ?? '–'}
                          </span>
                          <span className={clsx('flex-1 truncate text-left', m.winner_id === m.p2_id && 'font-semibold')}>{names[m.p2_id]}</span>
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Match result */}
      <Modal
        open={!!match}
        onClose={() => setMatch(null)}
        title="Результат матча"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMatch(null)}>
              Отмена
            </Button>
            <Button
              loading={saveScore.isPending}
              onClick={() =>
                saveScore.mutate({
                  score1: Number(score.score1 || 0),
                  score2: Number(score.score2 || 0),
                  winner_id: score.winner_id ? Number(score.winner_id) : null,
                  referee: score.referee || null,
                })
              }
            >
              Сохранить
            </Button>
          </>
        }
      >
        {match && (
          <div className="space-y-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
              <Field label={names[match.p1_id]}>
                <Input type="number" min={0} value={score.score1} onChange={(e) => setScore((s) => ({ ...s, score1: e.target.value }))} className="text-center text-lg font-bold" />
              </Field>
              <span className="pb-3 text-lg font-bold text-slate-400">:</span>
              <Field label={names[match.p2_id]}>
                <Input type="number" min={0} value={score.score2} onChange={(e) => setScore((s) => ({ ...s, score2: e.target.value }))} className="text-center text-lg font-bold" />
              </Field>
            </div>
            {t.format === 'single_elimination' && score.score1 !== '' && score.score1 === score.score2 && (
              <Field label="Победитель (ничья — доп. время / пенальти / решение судей)">
                <Select
                  value={score.winner_id}
                  onChange={(e) => setScore((s) => ({ ...s, winner_id: e.target.value }))}
                  placeholder="Выберите"
                  options={[
                    { value: match.p1_id, label: names[match.p1_id] },
                    { value: match.p2_id, label: names[match.p2_id] },
                  ]}
                />
              </Field>
            )}
            <Field label="Судья">
              <Input value={score.referee} onChange={(e) => setScore((s) => ({ ...s, referee: e.target.value }))} />
            </Field>
          </div>
        )}
      </Modal>

      {/* Participants */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Добавить участника" size="sm">
        <form onSubmit={submitParticipant} className="space-y-4">
          <Select
            value={participant.mode}
            onChange={(e) => setParticipant((p) => ({ ...p, mode: e.target.value }))}
            options={[
              { value: 'athlete', label: 'Спортсмен клуба' },
              { value: 'team', label: 'Команда (группа)' },
              { value: 'custom', label: 'Внешний участник' },
            ]}
          />
          {participant.mode === 'athlete' && (
            <Select
              required
              value={participant.athlete_id}
              onChange={(e) => setParticipant((p) => ({ ...p, athlete_id: e.target.value }))}
              placeholder="Выберите спортсмена"
              options={athletes
                .filter((a) => !t.participants.some((p) => p.athlete_id === a.id))
                .map((a) => ({ value: a.id, label: a.full_name }))}
            />
          )}
          {participant.mode === 'team' && (
            <Select required value={participant.group_id} onChange={(e) => setParticipant((p) => ({ ...p, group_id: e.target.value }))} placeholder="Выберите команду" options={refs.groupOptions} />
          )}
          {participant.mode === 'custom' && (
            <Input required placeholder="Название / ФИО" value={participant.name} onChange={(e) => setParticipant((p) => ({ ...p, name: e.target.value }))} />
          )}
          <Field label="Посев" hint="1 — сильнейший. Пусто — без посева">
            <Input type="number" min={0} value={participant.seed} onChange={(e) => setParticipant((p) => ({ ...p, seed: e.target.value }))} />
          </Field>
          <Button type="submit" className="w-full" loading={addP.isPending} icon={UserPlus}>
            Добавить
          </Button>
          <p className="text-center text-xs text-slate-500">Участников: {t.participants.length}</p>
        </form>
      </Modal>
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Удалить турнир?" loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </div>
  )
}
