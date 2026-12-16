import clsx from 'clsx'
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { dateLocale } from '@/i18n/dateLocale'
import { Ban, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Hourglass, MapPin, Plus, QrCode, User, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '@/api/client'
import { HelpBanner } from '@/components/HelpBanner'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, Card, FormModal, KeyValue, Modal, PageHeader, Segmented, Select } from '@/components/ui'
import { fmtTime, isoDate, isoLocal } from '@/lib/format'

const HOUR_START = 7
const HOUR_END = 23
const HOUR_PX = 56
const VIEW_OPTIONS = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
]

function sessionFields(refs) {
  return [
    { name: 'title', label: 'Название', required: true, span: 2 },
    { name: 'group_id', label: 'Группа', type: 'select', numeric: true, options: refs.groupOptions, hint: 'Тренер и зал подставятся из группы' },
    { name: 'direction_id', label: 'Направление', type: 'select', numeric: true, options: refs.directionOptions },
    { name: 'coach_id', label: 'Тренер', type: 'select', numeric: true, options: refs.coachOptions },
    { name: 'hall_id', label: 'Зал', type: 'select', numeric: true, options: refs.hallOptions },
    { name: 'start_at', label: 'Начало', type: 'datetime', required: true },
    { name: 'end_at', label: 'Конец', type: 'datetime', required: true },
    { name: 'capacity', label: 'Мест', type: 'number', min: 1 },
    { name: 'is_public', label: 'Доступно для онлайн-записи', type: 'checkbox', default: true },
    { name: 'notes', label: 'Заметки', type: 'textarea' },
  ]
}

/** Side-by-side lanes for sessions that overlap in time (like a calendar app). */
function layoutLanes(list) {
  const items = list
    .map((s) => ({ s, a: parseISO(s.start_at).getTime(), b: parseISO(s.end_at).getTime() }))
    .sort((x, y) => x.a - y.a || y.b - x.b)
  const out = new Map()
  let cluster = []
  let clusterEnd = -Infinity
  const flush = () => {
    const lanes = []
    for (const it of cluster) {
      let lane = lanes.findIndex((end) => end <= it.a)
      if (lane === -1) lane = lanes.push(0) - 1
      lanes[lane] = it.b
      out.set(it.s.id, { lane, lanes: 0 })
    }
    for (const it of cluster) out.get(it.s.id).lanes = lanes.length
    cluster = []
  }
  for (const it of items) {
    if (cluster.length && it.a >= clusterEnd) {
      flush()
      clusterEnd = -Infinity
    }
    cluster.push(it)
    clusterEnd = Math.max(clusterEnd, it.b)
  }
  if (cluster.length) flush()
  return out
}

function SessionBlock({ s, color, onClick, compact, lane = 0, lanes = 1 }) {
  const start = parseISO(s.start_at)
  const end = parseISO(s.end_at)
  const top = (start.getHours() + start.getMinutes() / 60 - HOUR_START) * HOUR_PX
  const height = Math.max(26, ((end - start) / 3600000) * HOUR_PX - 3)
  const w = 100 / lanes
  return (
    <button
      onClick={() => onClick(s)}
      className={clsx(
        'absolute cursor-pointer overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-left transition hover:z-10 hover:shadow-pop',
        s.status === 'cancelled' && 'opacity-50 line-through',
      )}
      style={{ top, height, left: `calc(${lane * w}% + 4px)`, width: `calc(${w}% - 8px)`, borderColor: color, background: `${color}14` }}
    >
      <p className="truncate text-xs font-semibold text-slate-800">{s.title}</p>
      {!compact && height > 36 && (
        <p className="truncate text-[11px] text-slate-500">
          {fmtTime(s.start_at)}–{fmtTime(s.end_at)}
        </p>
      )}
    </button>
  )
}

function TimeGrid({ days, sessions, colorOf, onOpen, onSlot }) {
  const hours = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i)
  const today = new Date()
  const nowTop = (today.getHours() + today.getMinutes() / 60 - HOUR_START) * HOUR_PX

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: days.length > 1 ? 860 : 0 }}>
        <div className="relative z-[5] grid border-b border-slate-100 bg-white" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
          <div />
          {days.map((d) => (
            <div key={d} className="py-3 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase">{format(d, 'EEE', { locale: dateLocale() })}</p>
              <p
                className={clsx(
                  'mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full text-[15px] font-semibold',
                  isSameDay(d, today) ? 'bg-brand-600 text-white' : 'text-slate-800',
                )}
              >
                {format(d, 'd')}
              </p>
            </div>
          ))}
        </div>
        <div className="relative grid pt-2" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
          <div>
            {hours.map((h) => (
              <div key={h} className="relative text-right" style={{ height: HOUR_PX }}>
                <span className="absolute -top-2 right-2 text-[11px] text-slate-400">{h}:00</span>
              </div>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className="relative border-l border-slate-100">
              {hours.map((h) => (
                <div
                  key={h}
                  onDoubleClick={() => onSlot?.(d, h)}
                  className="border-t border-slate-100 transition hover:bg-brand-50/30"
                  style={{ height: HOUR_PX }}
                />
              ))}
              {(() => {
                const list = sessions.filter((s) => isSameDay(parseISO(s.start_at), d))
                const lanes = layoutLanes(list)
                return list.map((s) => (
                  <SessionBlock key={s.id} s={s} color={colorOf(s)} onClick={onOpen} compact={days.length > 1} {...lanes.get(s.id)} />
                ))
              })()}
              {isSameDay(d, today) && nowTop > 0 && (
                <div className="pointer-events-none absolute inset-x-0 z-[4] h-0.5 bg-rose-500" style={{ top: nowTop }}>
                  <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-rose-500" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function MonthGrid({ anchor, sessions, colorOf, onDay }) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }),
  })
  return (
    <div className="grid grid-cols-7">
      {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
        <div key={d} className="border-b border-slate-100 py-2 text-center text-xs font-medium text-slate-500 uppercase">
          {d}
        </div>
      ))}
      {days.map((d) => {
        const list = sessions.filter((s) => isSameDay(parseISO(s.start_at), d))
        return (
          <button
            key={d}
            onClick={() => onDay(d)}
            className={clsx(
              'min-h-[104px] cursor-pointer border-b border-l border-slate-100 p-1.5 text-left transition hover:bg-slate-50',
              !isSameMonth(d, anchor) && 'bg-slate-50/50 text-slate-400',
            )}
          >
            <p className={clsx('mb-1 text-xs font-semibold', isSameDay(d, new Date()) && 'text-brand-600')}>{format(d, 'd')}</p>
            <div className="space-y-0.5">
              {list.slice(0, 3).map((s) => (
                <p key={s.id} className="truncate rounded px-1 text-[11px] font-medium" style={{ background: `${colorOf(s)}18`, color: '#334155' }}>
                  {fmtTime(s.start_at)} {s.title}
                </p>
              ))}
              {list.length > 3 && <p className="px-1 text-[11px] text-slate-500">+ ещё {list.length - 3}</p>}
            </div>
          </button>
        )
      })}
    </div>
  )
}

/** Booking block for athletes / parents: book, cancel, or queue up when the session is full. */
function MemberBooking({ session: s, kids, kidId, setKidId, actions: { book, unbook, joinQueue, leaveQueue } }) {
  const full = s.free_seats === 0
  const busy = book.isPending || unbook.isPending || joinQueue.isPending || leaveQueue.isPending
  return (
    <div className="w-full space-y-3">
      {kids.length > 1 && (
        <Select
          value={String(kidId)}
          onChange={(e) => setKidId(e.target.value)}
          options={kids.map((k) => ({ value: String(k.athlete.id), label: k.athlete.full_name }))}
        />
      )}
      {s.my_booked ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 p-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <Check className="size-4" /> Вы записаны
          </span>
          <Button variant="danger-ghost" size="sm" loading={unbook.isPending} disabled={busy} onClick={() => unbook.mutate(s.id)}>
            Отменить запись
          </Button>
        </div>
      ) : s.my_waitlist_position ? (
        <div className="space-y-2 rounded-xl bg-amber-50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <Hourglass className="size-4" /> Вы в листе ожидания: место №{s.my_waitlist_position}
          </p>
          <p className="text-[13px] leading-snug text-amber-700">Как только кто-то отменит запись, мы запишем вас автоматически и пришлём уведомление.</p>
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" loading={leaveQueue.isPending} disabled={busy} onClick={() => leaveQueue.mutate(s.id)}>
              Выйти из очереди
            </Button>
          </div>
        </div>
      ) : full ? (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
          <p className="text-sm text-slate-600">
            Все места заняты{s.waitlist_count ? `, в очереди: ${s.waitlist_count}` : ''}. Встаньте в лист ожидания — освободится место, запишем вас сами.
          </p>
          <div className="flex justify-end">
            <Button icon={Hourglass} loading={joinQueue.isPending} disabled={busy} onClick={() => joinQueue.mutate(s.id)}>
              Встать в очередь
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end">
          <Button icon={Check} loading={book.isPending} disabled={busy} onClick={() => book.mutate(s.id)}>
            Записаться
          </Button>
        </div>
      )}
    </div>
  )
}

export default function Schedule() {
  const navigate = useNavigate()
  const refs = useRefs()
  const { isStaff, isMember, isCoach } = useAuth()
  // a 7-column week does not fit a phone: phones open the day view
  const [view, setView] = useState(() => (window.matchMedia?.('(max-width: 639px)').matches ? 'day' : 'week'))
  const [anchor, setAnchor] = useState(new Date())
  const [filters, setFilters] = useState({ coach_id: '', hall_id: '', direction_id: '' })
  const [opened, setOpened] = useState(null)
  const [form, setForm] = useState(null) // { initial } | null

  const range = useMemo(() => {
    if (view === 'day') return [anchor, anchor]
    if (view === 'week') return [startOfWeek(anchor, { weekStartsOn: 1 }), endOfWeek(anchor, { weekStartsOn: 1 })]
    return [startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }), endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 })]
  }, [view, anchor])

  const params = {
    date_from: isoDate(range[0]),
    date_to: isoDate(range[1]),
    include_cancelled: isStaff,
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  }
  const { data: sessions = [] } = useApi('sessions', '/sessions', params)
  const colorOf = (s) => refs.directionById[s.direction_id]?.color || '#6366f1'

  const shift = (dir) => {
    const fn = view === 'day' ? addDays : view === 'week' ? addWeeks : addMonths
    setAnchor((a) => fn(a, dir))
  }

  const inv = ['sessions', 'dashboard']
  const create = useApiMutation((b) => api.post('/sessions', b), { invalidate: inv, success: 'Занятие создано', onSuccess: () => setForm(null) })
  const update = useApiMutation(({ id, ...b }) => api.patch(`/sessions/${id}`, b), { invalidate: inv, success: 'Сохранено', onSuccess: () => setForm(null) })
  const cancel = useApiMutation((id) => api.post(`/sessions/${id}/cancel`), { invalidate: inv, success: 'Занятие отменено', onSuccess: () => setOpened(null) })
  // athletes book themselves; parents choose which child
  const { data: kids = [] } = useApi('cabinet', isMember ? '/me/athletes' : null)
  const [kidId, setKidId] = useState('')
  const who = kids.length > 1 ? { athlete_id: kidId || kids[0]?.athlete.id } : undefined
  const done = { invalidate: inv, onSuccess: () => setOpened(null) }
  const book = useApiMutation((id) => api.post(`/sessions/${id}/book`, null, { params: who }), { ...done, success: 'Вы записаны!' })
  const unbook = useApiMutation((id) => api.delete(`/sessions/${id}/book`, { params: who }), { ...done, success: 'Запись отменена' })
  const joinQueue = useApiMutation((id) => api.post(`/sessions/${id}/waitlist`, null, { params: who }), {
    ...done,
    success: (d) => `${d?.detail || 'Вы в листе ожидания'}. Если место освободится — запишем автоматически и пришлём уведомление`,
  })
  const leaveQueue = useApiMutation((id) => api.delete(`/sessions/${id}/waitlist`, { params: who }), { ...done, success: 'Вы вышли из листа ожидания' })

  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    if (searchParams.get('new') === '1' && isStaff) {
      openCreate()
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openCreate = (day = new Date(), hour = 18) => {
    const start = new Date(day)
    start.setHours(hour, 0, 0, 0)
    setForm({ initial: { start_at: isoLocal(start), end_at: isoLocal(new Date(start.getTime() + 90 * 60000)), is_public: true } })
  }

  const submit = (v) => {
    const body = { ...v, start_at: v.start_at && `${v.start_at}:00`.slice(0, 19), end_at: v.end_at && `${v.end_at}:00`.slice(0, 19) }
    if (form.initial.id) update.mutate({ id: form.initial.id, ...body })
    else create.mutate(body)
  }

  const title =
    view === 'month'
      ? format(anchor, 'LLLL yyyy', { locale: dateLocale() })
      : view === 'week'
        ? `${format(range[0], 'd MMM', { locale: dateLocale() })} — ${format(range[1], 'd MMM yyyy', { locale: dateLocale() })}`
        : format(anchor, 'EEEE, d MMMM', { locale: dateLocale() })

  const days = view === 'day' ? [anchor] : eachDayOfInterval({ start: range[0], end: range[1] })

  return (
    <div>
      <PageHeader
        title="Расписание"
        description={isMember ? 'Ваши занятия и запись на тренировки' : 'Двойной клик по ячейке — быстрое создание занятия'}
        actions={
          isStaff && (
            <Button icon={Plus} onClick={() => openCreate()}>
              Новое занятие
            </Button>
          )
        }
      />
      {isStaff && <HelpBanner id="schedule" title="Как работать с расписанием" steps={['Нажмите на занятие — увидите тренера, зал и кнопку «Отметить»', 'Двойной клик по пустой клетке — быстро создать занятие', 'Регулярное расписание удобнее создать в группе: «Группы» → группа → «Расписание»']} />}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-3 sm:p-4 xl:flex-row xl:items-center">
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="icon" icon={ChevronLeft} onClick={() => shift(-1)} aria-label="Назад" />
            <Button variant="secondary" size="icon" icon={ChevronRight} onClick={() => shift(1)} aria-label="Вперёд" />
            <Button variant="secondary" size="sm" onClick={() => setAnchor(new Date())}>
              Сегодня
            </Button>
            <h2 className="ml-2 hidden text-[15px] font-semibold text-slate-900 capitalize sm:block">{title}</h2>
            <h2 className="ml-1 min-w-0 truncate text-[15px] font-semibold text-slate-900 first-letter:uppercase sm:hidden">{view === 'day' ? format(anchor, 'EEEEEE, d MMMM', { locale: dateLocale() }) : title}</h2>
          </div>
          <div className="sm:hidden">
            <Segmented value={view} onChange={setView} options={VIEW_OPTIONS} full />
          </div>
          <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
            {isStaff && (
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                <div className="col-span-2 min-w-0 sm:w-40">
                  <Select value={filters.direction_id} onChange={(e) => setFilters((f) => ({ ...f, direction_id: e.target.value }))} placeholder="Направления" options={refs.directionOptions} />
                </div>
                <div className="min-w-0 sm:w-40">
                  <Select value={filters.coach_id} onChange={(e) => setFilters((f) => ({ ...f, coach_id: e.target.value }))} placeholder="Тренеры" options={refs.coachOptions} />
                </div>
                <div className="min-w-0 sm:w-40">
                  <Select value={filters.hall_id} onChange={(e) => setFilters((f) => ({ ...f, hall_id: e.target.value }))} placeholder="Залы" options={refs.hallOptions} />
                </div>
              </div>
            )}
            <div className="hidden sm:block">
              <Segmented value={view} onChange={setView} options={VIEW_OPTIONS} />
            </div>
          </div>
        </div>

        {view === 'month' ? (
          <MonthGrid
            anchor={anchor}
            sessions={sessions}
            colorOf={colorOf}
            onDay={(d) => {
              setAnchor(d)
              setView('day')
            }}
          />
        ) : (
          <TimeGrid days={days} sessions={sessions} colorOf={colorOf} onOpen={setOpened} onSlot={isStaff ? openCreate : undefined} />
        )}
      </Card>

      {/* Session details */}
      <Modal open={!!opened} onClose={() => setOpened(null)} title={opened?.title} size="sm">
        {opened && (
          <div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge tone={opened.status === 'cancelled' ? 'red' : opened.status === 'done' ? 'green' : 'brand'} dot>
                {opened.status === 'cancelled' ? 'Отменено' : opened.status === 'done' ? 'Проведено' : 'Запланировано'}
              </Badge>
              {refs.directionById[opened.direction_id] && (
                <Badge>
                  <span className="size-2 rounded-full" style={{ background: colorOf(opened) }} /> {refs.directionById[opened.direction_id].name}
                </Badge>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              <KeyValue label={<span className="flex items-center gap-2"><Clock className="size-4" /> Время</span>}>
                {format(parseISO(opened.start_at), 'd MMM, HH:mm', { locale: dateLocale() })} – {fmtTime(opened.end_at)}
              </KeyValue>
              <KeyValue label={<span className="flex items-center gap-2"><User className="size-4" /> Тренер</span>}>{refs.coachById[opened.coach_id]?.full_name}</KeyValue>
              <KeyValue label={<span className="flex items-center gap-2"><MapPin className="size-4" /> Зал</span>}>{refs.hallById[opened.hall_id]?.name}</KeyValue>
              {isMember ? (
                opened.capacity ? (
                  <KeyValue label={<span className="flex items-center gap-2"><Users className="size-4" /> Свободных мест</span>}>
                    <span className={clsx('font-semibold', opened.free_seats === 0 ? 'text-rose-600' : 'text-emerald-600')}>
                      {opened.free_seats === 0 ? 'нет' : `${opened.free_seats} из ${opened.capacity}`}
                    </span>
                  </KeyValue>
                ) : null
              ) : (
                <>
                  <KeyValue label={<span className="flex items-center gap-2"><CalendarDays className="size-4" /> Отмечено</span>}>
                    {opened.attended_count}
                    {opened.capacity ? ` / ${opened.capacity}` : ''}
                  </KeyValue>
                  {(opened.booked_count > 0 || opened.waitlist_count > 0) && (
                    <KeyValue label={<span className="flex items-center gap-2"><Users className="size-4" /> Запись</span>}>
                      {opened.booked_count} записано{opened.waitlist_count ? ` · ${opened.waitlist_count} в очереди` : ''}
                    </KeyValue>
                  )}
                </>
              )}
            </div>
            {opened.notes && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{opened.notes}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {isStaff && opened.status !== 'cancelled' && (
                <>
                  {!isCoach && (
                    <Button variant="danger-ghost" icon={Ban} loading={cancel.isPending} onClick={() => cancel.mutate(opened.id)}>
                      Отменить
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setForm({ initial: { ...opened } })
                      setOpened(null)
                    }}
                  >
                    Изменить
                  </Button>
                  <Button icon={QrCode} onClick={() => navigate(`/attendance?session=${opened.id}`)}>
                    Отметить
                  </Button>
                </>
              )}
              {isMember && opened.status === 'scheduled' && !opened.group_id && (
                <MemberBooking
                  session={opened}
                  kids={kids}
                  kidId={kidId || kids[0]?.athlete.id}
                  setKidId={setKidId}
                  actions={{ book, unbook, joinQueue, leaveQueue }}
                />
              )}
            </div>
          </div>
        )}
      </Modal>

      <FormModal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.initial?.id ? 'Редактирование занятия' : 'Новое занятие'}
        description="Система проверит занятость зала и тренера"
        size="lg"
        fields={sessionFields(refs)}
        initialValues={form?.initial}
        onSubmit={submit}
        loading={create.isPending || update.isPending}
      />
    </div>
  )
}
