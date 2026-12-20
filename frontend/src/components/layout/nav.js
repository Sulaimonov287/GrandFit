import {
  Apple,
  Bot,
  Building2,
  Contact,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  CreditCard,
  Dumbbell,
  Gauge,
  Globe,
  LayoutDashboard,
  MessagesSquare,
  QrCode,
  Send,
  Settings,
  Sparkles,
  ShoppingBag,
  Store,
  Sun,
  Tag,
  Target,
  Trophy,
  UserCog,
  ServerCog,
  UserRound,
  Users,
  UsersRound,
  Wallet,
} from 'lucide-react'

/**
 * Navigation with role-based visibility.
 * roles: 'admin' (club_admin/manager), 'coach', 'member' (athlete/parent), 'home' (trains at home, no club), 'super'
 * badge: key of a live counter rendered next to the item (e.g. unread chat messages)
 */
export const NAV = [
  {
    section: 'Главное',
    items: [
      { to: '/', label: 'Дашборд', icon: LayoutDashboard, hint: 'Главные цифры клуба за сегодня', roles: ['admin', 'coach'] },
      { to: '/cabinet', label: 'Мой кабинет', icon: UserRound, hint: 'Абонемент, QR-пропуск, группы', roles: ['member'] },
      { to: '/my-day', label: 'Мой день', icon: Sun, hint: 'План дня, вода, сон, питание', roles: ['member', 'home'] },
      { to: '/my-plans', label: 'Тренировки и питание', icon: Apple, hint: 'Программы тренировок и рацион', roles: ['member', 'home'] },
      { to: '/exercises', label: 'Упражнения', icon: Dumbbell, hint: 'Картинки, 3D и тренировки с таймером', roles: ['member', 'home', 'admin', 'coach'] },
      { to: '/ai-coach', label: 'AI-тренер', icon: Sparkles, hint: 'План питания и тренировок под вашу цель', roles: ['member', 'home'], tag: 'AI' },
      { to: '/schedule', label: 'Расписание', icon: CalendarDays, hint: 'Календарь всех занятий', roles: ['admin', 'coach', 'member'] },
      { to: '/ai-coach', label: 'AI-ассистент', icon: Bot, hint: 'Тренировка на день или программа для спортсменов', roles: ['admin', 'coach'], tag: 'AI' },
      { to: '/attendance', label: 'Посещаемость', icon: QrCode, hint: 'Отметить, кто пришёл', roles: ['admin', 'coach'] },
      { to: '/messages', label: 'Рассылки', icon: Send, hint: 'Сообщения и письма на email', roles: ['admin', 'coach'] },
      { to: '/chat', label: 'Сообщения', icon: MessagesSquare, hint: 'Чат с тренером и спортсменами', roles: ['admin', 'coach', 'member'], badge: 'unread' },
    ],
  },
  {
    section: 'Клиенты',
    items: [
      { to: '/my-team', label: 'Моя команда', icon: Contact, hint: 'Регистрация спортсменов и родителей', roles: ['coach'] },
      { to: '/athletes', label: 'Спортсмены', icon: Users, hint: 'Все клиенты клуба', roles: ['admin', 'coach'] },
      { to: '/groups', label: 'Группы и команды', icon: UsersRound, hint: 'Составы и тренеры групп', roles: ['admin', 'coach'] },
      { to: '/plans', label: 'Программы и рационы', icon: ClipboardList, hint: 'Планы тренировок и питания', advanced: true, roles: ['admin', 'coach'] },
      { to: '/coaches', label: 'Тренеры', icon: Dumbbell, hint: 'Профили, зарплаты и заявки', roles: ['admin'], badge: 'applications' },
      { to: '/crm', label: 'CRM · Лиды', icon: Target, hint: 'Заявки новых клиентов', advanced: true, roles: ['admin', 'coach'] },
    ],
  },
  {
    section: 'Бизнес',
    items: [
      { to: '/subscriptions', label: 'Абонементы', icon: CreditCard, hint: 'Продажа и продление абонементов', roles: ['admin', 'coach'] },
      { to: '/finance', label: 'Финансы', icon: Wallet, hint: 'Доходы, расходы, отчёты', advanced: true, roles: ['admin'] },
      { to: '/shop', label: 'Магазин клуба', icon: ShoppingBag, hint: 'Товары, модерация и заказы маркетплейса', roles: ['admin'], badge: 'shopPending' },
    ],
  },
  {
    section: 'Спорт',
    items: [
      { to: '/stats', label: 'Статистика', icon: ChartNoAxesCombined, hint: 'Спортивные показатели', advanced: true, roles: ['admin', 'coach'] },
      { to: '/tournaments', label: 'Турниры', icon: Trophy, hint: 'Соревнования и сетки', advanced: true, roles: ['admin', 'coach', 'member'] },
    ],
  },
  {
    section: 'Система',
    items: [
      { to: '/settings', label: 'Настройки клуба', icon: Settings, hint: 'Филиалы, залы, сотрудники', roles: ['admin'] },
      { to: '/platform', label: 'Платформа', icon: Gauge, roles: ['super'] },
      { to: '/platform/clubs', label: 'Клубы', icon: Building2, roles: ['super'], badge: 'clubApplications' },
      { to: '/platform/users', label: 'Пользователи', icon: UserCog, roles: ['super'] },
      { to: '/platform/system', label: 'Система', icon: ServerCog, roles: ['super'] },
      { to: '/public-page', label: 'Публичная страница', icon: Globe, hint: 'Ссылка для новых клиентов', advanced: true, roles: ['admin'] },
      { to: '/market', label: 'Маркетплейс', icon: Store, hint: 'Товары всех клубов GrandFit', roles: ['admin', 'coach', 'member', 'home'] },
      { to: '/my-products', label: 'Мои товары', icon: Tag, hint: 'Продать свой товар через маркетплейс', roles: ['admin', 'coach', 'member'] },
    ],
  },
]

/** auth + { simple } — simple mode hides advanced sections for beginners */
export function navFor(auth, { simple = false } = {}) {
  const scopes = new Set()
  if (auth.isAdmin) scopes.add('admin')
  if (auth.isCoach) scopes.add('coach')
  if (auth.isMember) scopes.add('member')
  if (auth.isHome) scopes.add('home')
  if (auth.isSuper && !auth.actingClubId) scopes.add('super')
  if (auth.isSuper && auth.actingClubId) scopes.add('admin')
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.roles.some((r) => scopes.has(r)) && !(simple && i.advanced)),
  })).filter(
    (s) => s.items.length,
  )
}
