import clsx from 'clsx'
import {
  Apple,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Command,
  CreditCard,
  Hand,
  MessagesSquare,
  MousePointerClick,
  PartyPopper,
  QrCode,
  Sparkles,
  Sun,
  UserRound,
  Users,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/auth/AuthContext'
import { usePrefs } from '@/prefs/PrefsProvider'
import { EASE_OUT } from './motion'
import { Button, Switch } from './ui'

const COMMON_END = [
  {
    icon: Command,
    color: 'from-slate-700 to-slate-900',
    title: 'Быстрый поиск',
    text: 'Нажмите Ctrl + K (или кнопку «Поиск» сверху), начните печатать — и сразу перейдёте в нужный раздел или к спортсмену.',
  },
  {
    icon: Sparkles,
    color: 'from-violet-500 to-fuchsia-500',
    title: 'Сделайте под себя',
    text: 'Включите «Простой режим», чтобы в меню остались только основные разделы. Тёмная тема — кнопкой ☀/🌙 в правом верхнем углу.',
    settings: true,
  },
]

const STEPS = {
  admin: [
    { icon: Hand, color: 'from-brand-500 to-violet-500', title: 'Добро пожаловать в GrandFit!', text: 'Это панель управления вашим клубом. За минуту покажем главное — дальше всё интуитивно.' },
    { icon: MousePointerClick, color: 'from-sky-500 to-cyan-500', title: 'Меню слева', text: 'Разделы сгруппированы: «Главное», «Клиенты», «Бизнес». Под каждым пунктом есть короткая подсказка — что там внутри.' },
    { icon: Users, color: 'from-emerald-500 to-teal-500', title: 'Начните с чек-листа', text: 'На главной странице есть «Первые шаги»: филиал → направление → тренер → группа → тариф → спортсмен. Отмечается автоматически.' },
    { icon: CreditCard, color: 'from-amber-500 to-orange-500', title: 'Частые задачи — в один клик', text: 'Крупные кнопки «Быстрые действия»: добавить спортсмена, продать абонемент, отметить посещение, создать занятие.' },
    ...COMMON_END,
  ],
  coach: [
    { icon: Hand, color: 'from-brand-500 to-violet-500', title: 'Здравствуйте, тренер!', text: 'Здесь ваши группы, расписание и спортсмены. Покажем самое важное за минуту.' },
    { icon: Users, color: 'from-orange-500 to-rose-500', title: 'Моя команда', text: 'Регистрируйте людей сами: выберите роль «Спортсмен» (сразу попадёт в вашу группу) или «Родитель» (привяжется к ребёнку).' },
    { icon: CalendarDays, color: 'from-sky-500 to-cyan-500', title: 'Расписание и посещаемость', text: 'В «Расписании» — все ваши занятия. Нажмите на занятие → «Отметить», чтобы отметить, кто пришёл. Занятие спишется с абонемента само.' },
    { icon: Apple, color: 'from-emerald-500 to-teal-500', title: 'Программы и рационы', text: 'Откройте спортсмена → вкладка «Тренировки и питание». Можно назначить план сразу всей группе.' },
    { icon: MessagesSquare, color: 'from-amber-500 to-orange-500', title: 'Сообщения', text: 'Спортсмены и родители пишут вам в чат. Новые сообщения появляются мгновенно — с красным счётчиком в меню.' },
    ...COMMON_END,
  ],
  home: [
    { icon: Hand, color: 'from-brand-500 to-violet-500', title: 'Добро пожаловать!', text: 'Вы тренируетесь самостоятельно — GrandFit поможет составить план и не сбиться с пути.' },
    { icon: Sun, color: 'from-amber-500 to-orange-500', title: 'Мой день', text: 'План на сегодня: упражнения, питание, вода, сон и вес. Отмечайте выполненное галочками.' },
    { icon: Apple, color: 'from-emerald-500 to-teal-500', title: 'AI-тренер', text: 'Скажите цель — похудеть, набрать массу, стать сильнее — и получите программу тренировок дома и рацион питания.' },
    ...COMMON_END,
  ],
  member: [
    { icon: Hand, color: 'from-brand-500 to-violet-500', title: 'Добро пожаловать!', text: 'Это ваш личный кабинет в клубе. Здесь всё о тренировках — покажем, где что.' },
    { icon: UserRound, color: 'from-sky-500 to-cyan-500', title: 'Мой кабинет', text: 'Остаток занятий, срок абонемента и QR-код. Покажите QR на рецепции — посещение отметится автоматически.' },
    { icon: Sun, color: 'from-amber-500 to-orange-500', title: 'Мой день', text: 'Ваш план на день: тренировки группы, упражнения от тренера, питание, вода и сон. Отмечайте выполненное галочками.' },
    { icon: QrCode, color: 'from-emerald-500 to-teal-500', title: 'Мои группы', text: 'Когда тренер добавит вас в группу, в кабинете появятся дни и часы тренировок и кнопка «Написать тренеру».' },
    ...COMMON_END,
  ],
}

const tourKey = (uid) => `gf_tour_done_${uid}`

export function Onboarding() {
  const auth = useAuth()
  const { simple, setSimple, resolved, setTheme } = usePrefs()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const role = auth.isHome ? 'home' : auth.isMember ? 'member' : auth.isCoach ? 'coach' : 'admin'
  const steps = STEPS[role]

  useEffect(() => {
    if (!auth.user || auth.isSuper) return undefined
    let done = true
    try {
      done = !!localStorage.getItem(tourKey(auth.user.id))
    } catch {
      /* ignore */
    }
    const t = done ? null : setTimeout(() => setOpen(true), 900)
    const reopen = () => {
      setStep(0)
      setOpen(true)
    }
    window.addEventListener('gf:tour', reopen)
    return () => {
      clearTimeout(t)
      window.removeEventListener('gf:tour', reopen)
    }
  }, [auth.user, auth.isSuper])

  const close = () => {
    setOpen(false)
    try {
      localStorage.setItem(tourKey(auth.user.id), '1')
    } catch {
      /* ignore */
    }
  }
  const go = (d) => {
    setDir(d)
    setStep((s) => Math.min(steps.length - 1, Math.max(0, s + d)))
  }
  const s = steps[step]
  const last = step === steps.length - 1

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" onKeyDown={(e) => e.key === 'ArrowRight' && go(1)}>
          <motion.div className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-pop ring-1 ring-slate-900/5"
          >
            <div className="relative h-44 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={step}
                  className={clsx('absolute inset-0 flex items-center justify-center bg-gradient-to-br', s.color)}
                  initial={{ opacity: 0, x: dir * 60 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: dir * -60 }}
                  transition={{ duration: 0.4, ease: EASE_OUT }}
                >
                  <div className="absolute -top-10 -left-10 size-40 rounded-full bg-white/15 blur-2xl" />
                  <div className="absolute -right-8 -bottom-12 size-44 rounded-full bg-black/10 blur-2xl" />
                  <motion.div
                    initial={{ scale: 0.6, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
                    className="flex size-20 items-center justify-center rounded-3xl bg-white/20 shadow-xl ring-1 ring-white/30 backdrop-blur"
                  >
                    {last ? <PartyPopper className="size-10 text-white" /> : <s.icon className="size-10 text-white" strokeWidth={1.75} />}
                  </motion.div>
                </motion.div>
              </AnimatePresence>
              <button onClick={close} className="absolute top-3 right-3 z-10 cursor-pointer rounded-full bg-black/15 px-3 py-1 text-xs font-medium text-white backdrop-blur transition hover:bg-black/25">
                Пропустить
              </button>
            </div>

            <div className="px-7 pt-6 pb-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={step} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
                  <p className="text-xs font-semibold text-brand-600">
                    Шаг {step + 1} из {steps.length}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">{s.title}</h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{s.text}</p>
                  {s.settings && (
                    <div className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-4">
                      <div className="flex items-center justify-between text-sm font-medium text-slate-800">
                        Простой режим <Switch checked={simple} onChange={setSimple} />
                      </div>
                      <div className="flex items-center justify-between text-sm font-medium text-slate-800">
                        Тёмная тема <Switch checked={resolved === 'dark'} onChange={(v) => setTheme(v ? 'dark' : 'light')} />
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              <div className="mt-6 flex items-center justify-between">
                <div className="flex gap-1.5">
                  {steps.map((_, i) => (
                    <motion.button
                      key={i}
                      onClick={() => {
                        setDir(i > step ? 1 : -1)
                        setStep(i)
                      }}
                      animate={{ width: i === step ? 22 : 8, backgroundColor: i === step ? '#4f46e5' : i < step ? '#a5b4fc' : '#cbd5e1' }}
                      className="h-2 cursor-pointer rounded-full"
                    />
                  ))}
                </div>
                <div className="flex gap-2">
                  {step > 0 && <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => go(-1)} />}
                  {last ? (
                    <Button size="sm" onClick={close}>Начать работу</Button>
                  ) : (
                    <Button size="sm" iconRight={ArrowRight} onClick={() => go(1)}>Далее</Button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
