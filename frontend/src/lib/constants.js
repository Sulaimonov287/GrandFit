// Labels and colors for backend enums. Keep in sync with app/core/enums.py

export const ROLES = {
  super_admin: 'Super Admin',
  club_admin: 'Владелец клуба',
  manager: 'Менеджер',
  coach: 'Тренер',
  athlete: 'Спортсмен',
  parent: 'Родитель',
  home_athlete: 'Тренируюсь дома',
}

export const SPORT_TYPES = {
  combat: 'Единоборства',
  team: 'Командные',
  cyclic: 'Циклические',
  fitness: 'Фитнес',
  other: 'Другое',
}

export const GROUP_LEVELS = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  pro: 'Pro',
}

export const MEMBER_ROLES = {
  member: 'Участник',
  captain: 'Капитан',
  main: 'Основной состав',
  reserve: 'Запас',
}

export const SALARY_SCHEMES = {
  fixed: 'Фиксированная',
  per_session: 'За тренировку',
  per_athlete: 'За спортсмена',
}

export const TARIFF_KINDS = {
  time: 'По времени',
  visits: 'По занятиям',
  unlimited: 'Безлимит',
  personal: 'Персональный',
  family: 'Семейный',
}

export const SUB_STATUS = {
  active: { label: 'Активен', tone: 'green' },
  frozen: { label: 'Заморожен', tone: 'sky' },
  expired: { label: 'Истёк', tone: 'slate' },
  cancelled: { label: 'Отменён', tone: 'red' },
}

export const ATTENDANCE = {
  present: { label: 'Был', tone: 'green' },
  late: { label: 'Опоздал', tone: 'amber' },
  absent: { label: 'Не был', tone: 'red' },
  excused: { label: 'Уважит.', tone: 'sky' },
}

export const PAYMENT_METHODS = { cash: 'Наличные', card: 'Карта', online: 'Онлайн' }

export const LEAD_STATUS = {
  new: { label: 'Новые', tone: 'brand' },
  contacted: { label: 'Связались', tone: 'sky' },
  trial: { label: 'Пробная', tone: 'amber' },
  converted: { label: 'Клиенты', tone: 'green' },
  lost: { label: 'Отказ', tone: 'slate' },
}

export const CLUB_STATUS = {
  trial: { label: 'Пробный', tone: 'amber' },
  active: { label: 'Активен', tone: 'green' },
  suspended: { label: 'Заблокирован', tone: 'red' },
  cancelled: { label: 'Отключён', tone: 'slate' },
  pending: { label: 'Заявка', tone: 'brand' },
  rejected: { label: 'Отклонён', tone: 'red' },
}

export const TOURNAMENT_FORMATS = {
  single_elimination: 'Плей-офф',
  round_robin: 'Круговая система',
}

export const TOURNAMENT_STATUS = {
  draft: { label: 'Черновик', tone: 'slate' },
  in_progress: { label: 'Идёт', tone: 'amber' },
  finished: { label: 'Завершён', tone: 'green' },
}

export const EVENT_KINDS = {
  achievement: { label: 'Достижение', tone: 'amber' },
  injury: { label: 'Травма', tone: 'red' },
  note: { label: 'Заметка', tone: 'slate' },
}

export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

export const toOptions = (obj) =>
  Object.entries(obj).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v.label }))

// Demo accounts (password demo1234) exist only in local/demo databases; the server build sets VITE_DEMO=0
export const SHOW_DEMO = import.meta.env.VITE_DEMO !== '0'
