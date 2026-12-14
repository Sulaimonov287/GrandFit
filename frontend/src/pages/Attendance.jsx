import clsx from 'clsx'
import { CheckCircle2, CircleAlert, ClipboardCheck, QrCode, ScanLine, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '@/api/client'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Spinner, ScrollRow } from '@/components/ui'
import { ATTENDANCE } from '@/lib/constants'
import { fmtDate, fmtTime, isoDate } from '@/lib/format'

function CheckIn({ sessionId }) {
  const [token, setToken] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef(null)
  const [history, setHistory] = useState([])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const scan = async (e) => {
    e.preventDefault()
    if (!token.trim()) return
    setLoading(true)
    try {
      const { data } = await api.post('/attendance/scan', { qr_token: token.trim(), session_id: sessionId || null })
      setResult(data)
      if (data.ok) setHistory((h) => [{ ...data, at: new Date() }, ...h].slice(0, 6))
    } catch (err) {
      setResult({ ok: false, message: errorMessage(err) })
    } finally {
      setToken('')
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="relative bg-ink-950 p-6 text-white">
        <div className="absolute -top-16 -right-10 size-48 rounded-full bg-brand-600/40 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-white/10">
            <ScanLine className="size-6 text-brand-300" />
          </div>
          <div>
            <p className="font-semibold">QR Check-in</p>
            <p className="text-xs text-slate-400">Отсканируйте код спортсмена — занятие спишется автоматически</p>
          </div>
        </div>
        <form onSubmit={scan} className="relative mt-5 flex flex-col gap-2 sm:flex-row">
          <Input
            ref={inputRef}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Наведите сканер или вставьте код…"
            className="border-white/10 bg-white/5 text-white placeholder:text-slate-500 focus:border-brand-400 focus:ring-brand-500/20"
          />
          <Button type="submit" loading={loading} icon={QrCode}>
            Отметить
          </Button>
        </form>
      </div>

      <div className="p-5">
        {result && (
          <div
            className={clsx(
              'flex animate-scale-in items-start gap-3 rounded-xl p-4',
              result.ok ? (result.warning ? 'bg-amber-50' : 'bg-emerald-50') : 'bg-rose-50',
            )}
          >
            {result.ok ? (
              result.warning ? <CircleAlert className="size-6 shrink-0 text-amber-600" /> : <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="size-6 shrink-0 text-rose-600" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{result.athlete?.full_name || result.message}</p>
              {result.athlete && <p className="text-sm text-slate-600">{result.message}</p>}
              {result.session_title && <p className="mt-1 text-xs text-slate-500">{result.session_title}</p>}
              {result.warning && <p className="mt-1 text-sm font-medium text-amber-700">{result.warning}</p>}
              {result.ok && (result.visits_left != null || result.subscription_end) && (
                <p className="mt-1 text-xs text-slate-600">
                  {result.visits_left != null && <>Осталось занятий: <b>{result.visits_left}</b> · </>}
                  {result.subscription_end && <>до {fmtDate(result.subscription_end)}</>}
                </p>
              )}
            </div>
          </div>
        )}
        {!result && <p className="py-6 text-center text-sm text-slate-400">Ожидание сканирования…</p>}
        {history.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Последние отметки</p>
            {history.map((h, i) => (
              <div key={i} className="flex items-center gap-3 py-1.5">
                <Avatar name={h.athlete.full_name} size="xs" />
                <span className="flex-1 truncate text-sm text-slate-700">{h.athlete.full_name}</span>
                <span className="text-xs text-slate-400">{fmtTime(h.at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

function Roster({ session }) {
  const { data: roster = [], isLoading } = useApi('roster', `/sessions/${session.id}/roster`)
  const [marks, setMarks] = useState({})
  useEffect(() => {
    setMarks(Object.fromEntries(roster.map((r) => [r.athlete.id, r.attendance_status])))
  }, [roster])

  const save = useApiMutation((items) => api.post(`/attendance/sessions/${session.id}`, { items }), {
    invalidate: ['roster', 'sessions', 'dashboard', 'athletes'],
    success: 'Посещаемость сохранена',
  })

  const changed = useMemo(
    () => roster.filter((r) => marks[r.athlete.id] && marks[r.athlete.id] !== r.attendance_status),
    [roster, marks],
  )
  const markAll = () => setMarks(Object.fromEntries(roster.map((r) => [r.athlete.id, marks[r.athlete.id] || 'present'])))

  if (isLoading) return <Spinner />
  if (!roster.length) return <EmptyState title="В занятии нет участников" description="Добавьте спортсменов в группу или примите запись" />

  const present = Object.values(marks).filter((m) => m === 'present' || m === 'late').length

  return (
    <div>
      <div className="flex items-center justify-between gap-3 px-5 pb-3">
        <p className="text-sm text-slate-500">
          Присутствуют: <b className="text-slate-900">{present}</b> из {roster.length}
        </p>
        <Button size="sm" variant="secondary" onClick={markAll}>
          Все присутствуют
        </Button>
      </div>
      <div className="divide-y divide-slate-100 border-y border-slate-100">
        {roster.map((r) => (
          <div key={r.athlete.id} className="flex flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={r.athlete.full_name} size="sm" />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800">{r.athlete.full_name}</p>
                <p className="text-xs">
                  {r.has_subscription ? (
                    <span className="text-slate-500">{r.visits_left != null ? `осталось ${r.visits_left} зан.` : 'безлимит'}</span>
                  ) : (
                    <span className="font-medium text-rose-600">нет абонемента</span>
                  )}
                  {r.source === 'booking' && <Badge tone="violet" className="ml-2">запись</Badge>}
                </p>
              </div>
            </div>
            <div className="flex gap-1">
              {Object.entries(ATTENDANCE).map(([key, v]) => (
                <button
                  key={key}
                  onClick={() => setMarks((m) => ({ ...m, [r.athlete.id]: key }))}
                  className={clsx(
                    'cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                    marks[r.athlete.id] === key
                      ? {
                          green: 'bg-emerald-600 text-white',
                          amber: 'bg-amber-500 text-white',
                          red: 'bg-rose-600 text-white',
                          sky: 'bg-sky-600 text-white',
                        }[v.tone]
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-end p-4">
        <Button
          icon={ClipboardCheck}
          disabled={!changed.length}
          loading={save.isPending}
          onClick={() => save.mutate(changed.map((r) => ({ athlete_id: r.athlete.id, status: marks[r.athlete.id] })))}
        >
          Сохранить {changed.length > 0 && `(${changed.length})`}
        </Button>
      </div>
    </div>
  )
}

export default function Attendance() {
  const refs = useRefs()
  const [params, setParams] = useSearchParams()
  const [day, setDay] = useState(isoDate())
  const { data: sessions = [] } = useApi('sessions', '/sessions', { date_from: day, date_to: day })
  const selectedId = Number(params.get('session')) || null
  const { data: selectedExternal } = useApi('sessions', selectedId ? `/sessions/${selectedId}` : null)
  const selected = sessions.find((s) => s.id === selectedId) || selectedExternal

  return (
    <div>
      <PageHeader title="Посещаемость" description="QR-сканирование на рецепции и отметка тренером" />
      <HelpBanner id="attendance" title="Два способа отметить посещение" steps={['Слева — QR: спортсмен показывает код из кабинета, вы сканируете или вставляете его', 'Справа — выберите занятие и нажмите «Был» / «Не был» напротив каждого, затем «Сохранить»', 'Занятие спишется с абонемента автоматически']} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[400px_1fr]">
        <CheckIn sessionId={selectedId} />

        <Card>
          <CardHeader
            title="Отметка по занятию"
            description={selected ? `${selected.title} · ${fmtDate(selected.start_at, 'd MMM')} ${fmtTime(selected.start_at)}` : 'Выберите занятие'}
            action={<Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-40 py-1.5" />}
          />
          <ScrollRow className="flex gap-2 px-5 pb-4">
            {sessions.length === 0 && <p className="text-sm text-slate-400">На этот день занятий нет</p>}
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => setParams({ session: s.id })}
                className={clsx(
                  'shrink-0 cursor-pointer rounded-xl border px-3.5 py-2 text-left transition',
                  s.id === selectedId ? 'border-brand-400 bg-brand-50 ring-4 ring-brand-100' : 'border-slate-200 hover:border-slate-300',
                )}
              >
                <p className="text-xs font-semibold text-slate-500">
                  {fmtTime(s.start_at)}–{fmtTime(s.end_at)}
                </p>
                <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                  <span className="size-2 rounded-full" style={{ background: refs.directionById[s.direction_id]?.color }} />
                  {s.title}
                </p>
              </button>
            ))}
          </ScrollRow>
          {selected ? <Roster key={selected.id} session={selected} /> : <EmptyState icon={ClipboardCheck} title="Занятие не выбрано" />}
        </Card>
      </div>
    </div>
  )
}
