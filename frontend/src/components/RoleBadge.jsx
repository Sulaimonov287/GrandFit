import clsx from 'clsx'
import { Briefcase, Dumbbell, Flame, House, Lock, Shield, Users } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { ROLES } from '@/lib/constants'

export const ROLE_META = {
  super_admin: { icon: Shield, color: 'bg-slate-200 text-slate-900', text: 'Управление платформой' },
  club_admin: { icon: Shield, color: 'bg-[#E3B341] text-[#111318]', text: 'Полный доступ к клубу' },
  manager: { icon: Briefcase, color: 'bg-sky-400 text-[#111318]', text: 'Клиенты, абонементы, расписание' },
  coach: { icon: Dumbbell, color: 'bg-emerald-400 text-[#111318]', text: 'Свои группы и спортсмены' },
  athlete: { icon: Flame, color: 'bg-orange-400 text-[#111318]', text: 'Личный кабинет спортсмена' },
  parent: { icon: Users, color: 'bg-violet-400 text-[#111318]', text: 'Кабинет родителя' },
  home_athlete: { icon: House, color: 'bg-teal-400 text-[#111318]', text: 'Тренировки и питание дома' },
}

/**
 * Shows the signed-in user's role. Roles are assigned by the club (admin approves coaches,
 * coaches register athletes & parents) — a user can never pick or switch it here.
 */
export function RoleBadge() {
  const { role } = useAuth()
  const meta = ROLE_META[role] || ROLE_META.club_admin
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5" title="Роль назначается клубом">
      <span className={clsx('flex size-8 items-center justify-center rounded-lg', meta.color)}>
        <meta.icon className="size-4" strokeWidth={2.4} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">{ROLES[role]}</span>
        <span className="block truncate text-[11px] text-slate-500">{meta.text}</span>
      </span>
      <Lock className="size-3.5 text-slate-600" />
    </div>
  )
}
