import clsx from 'clsx'
import { CalendarClock, Crown, MapPin, MessageCircle, UsersRound } from 'lucide-react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { useApi } from '@/api/hooks'
import { Stagger, StaggerItem } from '@/components/motion'
import { Avatar, Badge, Button, Card, EmptyState } from '@/components/ui'
import { GROUP_LEVELS, MEMBER_ROLES, WEEKDAYS } from '@/lib/constants'
import { fromNow, humanDay, fmtTime } from '@/lib/format'

/** Groups of the athlete with their weekly training days & hours (appears once a coach adds them). */
export function MyGroups({ athleteId }) {
  const navigate = useNavigate()
  const { data: groups = [], isLoading } = useApi('my-groups', '/me/groups', { athlete_id: athleteId })
  const today = (new Date().getDay() + 6) % 7

  if (!isLoading && groups.length === 0)
    return (
      <Card>
        <EmptyState icon={UsersRound} title="Вы пока не состоите в группе" description="Когда тренер добавит вас в группу, здесь появятся ваши тренировочные дни и часы" />
      </Card>
    )

  return (
    <Stagger className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {groups.map((g) => (
        <StaggerItem key={g.id}>
          <Card className="relative h-full overflow-hidden p-5">
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: g.direction?.color }} />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: g.direction?.color }}>{g.direction?.name}</p>
                <p className="mt-0.5 text-lg font-semibold text-slate-900">{g.name}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="brand">{GROUP_LEVELS[g.level]}</Badge>
                  {g.role !== 'member' && (
                    <Badge tone={g.role === 'captain' ? 'amber' : 'green'}>
                      {g.role === 'captain' && <Crown className="size-3" />} {MEMBER_ROLES[g.role]}
                    </Badge>
                  )}
                  {g.jersey_number && <Badge>№ {g.jersey_number}</Badge>}
                </div>
              </div>
              {g.next_session && (
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-right">
                  <p className="flex items-center justify-end gap-1 text-[11px] font-semibold text-emerald-700 uppercase"><CalendarClock className="size-3.5" /> Следующая</p>
                  <p className="text-sm font-bold text-slate-900 capitalize">{humanDay(g.next_session.start_at)}, {fmtTime(g.next_session.start_at)}</p>
                  <p className="text-[11px] text-emerald-700">{fromNow(g.next_session.start_at)}</p>
                </div>
              )}
            </div>

            {/* weekly grid */}
            <div className="mt-5 grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((w, i) => {
                const slots = g.slots.filter((s) => s.weekday === i)
                const has = slots.length > 0
                return (
                  <motion.div
                    key={w}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 + i * 0.03 }}
                    className={clsx(
                      'flex min-h-[74px] flex-col items-center rounded-xl border px-1 py-2 text-center',
                      has ? 'border-transparent text-white shadow-md' : 'border-dashed border-slate-200 text-slate-300',
                      i === today && !has && 'border-slate-300',
                    )}
                    style={has ? { background: `linear-gradient(160deg, ${g.direction?.color || '#6366f1'}, ${g.direction?.color || '#6366f1'}cc)` } : undefined}
                  >
                    <span className={clsx('text-[11px] font-bold uppercase', i === today && (has ? 'underline underline-offset-2' : 'text-slate-500'))}>{w}</span>
                    {slots.map((s) => (
                      <span key={s.start} className="mt-1 text-[11px] leading-tight font-semibold tabular-nums">
                        {s.start}
                        <br />
                        <span className="font-normal opacity-80">{s.end}</span>
                      </span>
                    ))}
                  </motion.div>
                )
              })}
            </div>
            {g.slots.length === 0 && <p className="mt-3 text-sm text-slate-400">Тренер ещё не составил расписание группы</p>}
            {g.slots[0]?.hall && (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-500"><MapPin className="size-4" /> {[...new Set(g.slots.map((s) => s.hall).filter(Boolean))].join(', ')}</p>
            )}

            {g.coach && (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <Avatar name={g.coach.full_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{g.coach.full_name}</p>
                  <p className="truncate text-xs text-slate-500">{g.coach.specialization || 'Тренер'}</p>
                </div>
                {g.coach.user_id && (
                  <Button size="sm" variant="secondary" icon={MessageCircle} onClick={() => navigate(`/chat?user=${g.coach.user_id}`)}>
                    Написать
                  </Button>
                )}
              </div>
            )}
          </Card>
        </StaggerItem>
      ))}
    </Stagger>
  )
}
