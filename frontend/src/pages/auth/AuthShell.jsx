import '@fontsource-variable/plus-jakarta-sans'
import { CalendarCheck, ChartNoAxesCombined, MessagesSquare, QrCode, Sun, Trophy } from 'lucide-react'
import { motion } from 'motion/react'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Logo } from '@/components/layout/Logo'
import { t } from '@/i18n'
import { EASE_OUT } from '@/components/motion'

const FEATURES = [
  { icon: CalendarCheck, title: 'Умное расписание', text: 'Без конфликтов залов и тренеров' },
  { icon: QrCode, title: 'QR-посещаемость', text: 'Автосписание с абонемента' },
  { icon: Sun, title: 'Мой день', text: 'Планер, питание и тренировки' },
  { icon: MessagesSquare, title: 'Чат с тренером', text: 'Мгновенно, через WebSocket' },
  { icon: ChartNoAxesCombined, title: 'Статистика', text: 'Метрики под любой спорт' },
  { icon: Trophy, title: 'Турниры', text: 'Плей-офф и круговая система' },
]

const word = {
  hidden: { opacity: 0, y: 24, filter: 'blur(6px)' },
  show: (i) => ({ opacity: 1, y: 0, filter: 'blur(0px)', transition: { delay: 0.15 + i * 0.06, duration: 0.6, ease: EASE_OUT } }),
}

export function AuthShell({ children }) {
  // whole phrases go through t(): word-by-word translation would read badly
  const title = t('Один сервис для').split(' ')
  const accent = t('всего спортивного клуба').split(' ')

  return (
    <div className="flex min-h-screen bg-white">
      <div className="flex flex-1 flex-col px-6 py-8 sm:px-12 lg:px-16">
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE_OUT }} className="flex items-center justify-between">
          <Logo />
          <LanguageSwitcher />
        </motion.div>
        <div className="flex flex-1 items-center justify-center py-10">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1, ease: EASE_OUT }}
            className="w-full max-w-[400px]"
          >
            {children}
          </motion.div>
        </div>
        <p className="text-xs text-slate-400">© {new Date().getFullYear()} GrandFit · Платформа для спортивных клубов</p>
      </div>

      <div className="relative hidden w-[48%] overflow-hidden bg-night-950 lg:block">
        <motion.div
          className="absolute -top-32 -right-32 size-[560px] rounded-full bg-brand-600/35 blur-3xl"
          animate={{ x: [0, -40, 0], y: [0, 40, 0], scale: [1, 1.08, 1] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="absolute -bottom-40 -left-24 size-[480px] rounded-full bg-fuchsia-600/25 blur-3xl"
          animate={{ x: [0, 50, 0], y: [0, -30, 0], scale: [1, 1.12, 1] }}
          transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="absolute top-1/3 left-1/3 size-[260px] rounded-full bg-sky-500/15 blur-3xl"
          animate={{ x: [0, 60, -20, 0], y: [0, 30, 60, 0] }}
          transition={{ duration: 24, repeat: Infinity, ease: 'easeInOut' }}
        />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: 'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 75%)',
          }}
        />

        <div className="relative flex h-full flex-col justify-center px-14 xl:px-20">
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300 backdrop-blur"
          >
            <motion.span
              className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400"
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
            />
            Бокс · Футбол · Плавание · Фитнес · и любые другие
          </motion.span>

          <h2 className="font-display text-4xl leading-[1.12] font-extralight tracking-tight text-white xl:text-[46px]">
            {title.map((w, i) => (
              <motion.span key={w} custom={i} variants={word} initial="hidden" animate="show" className="mr-3 inline-block">
                {w}
              </motion.span>
            ))}
            <br />
            {accent.map((w, i) => (
              <motion.span key={w} custom={i + title.length} variants={word} initial="hidden" animate="show" className="text-gold mr-3 inline-block font-bold">
                {w}
              </motion.span>
            ))}
          </h2>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7, duration: 0.6 }}
            className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-400"
          >
            Абонементы, расписание, посещаемость, финансы, чат, планы питания и тренировок — в одном красивом интерфейсе.
          </motion.p>

          <motion.div
            className="mt-10 grid grid-cols-2 gap-3"
            initial="hidden"
            animate="show"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.8 } } }}
          >
            {FEATURES.map((f) => (
              <motion.div
                key={f.title}
                variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } } }}
                whileHover={{ y: -3, backgroundColor: 'rgba(255,255,255,0.06)' }}
                className="group rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 backdrop-blur"
              >
                <f.icon className="mb-2.5 size-5 text-brand-400 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
                <p className="text-sm font-semibold text-white">{f.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{f.text}</p>
              </motion.div>
            ))}
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0, y: [0, -8, 0] }}
            transition={{ opacity: { delay: 1.3, duration: 0.6 }, x: { delay: 1.3, duration: 0.6, ease: EASE_OUT }, y: { delay: 2, duration: 5, repeat: Infinity, ease: 'easeInOut' } }}
            className="absolute right-10 bottom-10 hidden w-56 rounded-2xl border border-white/10 bg-white/[0.07] p-4 shadow-2xl backdrop-blur-xl xl:block"
          >
            <p className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">Посещаемость сегодня</p>
            <div className="mt-2 flex items-end gap-1">
              {[40, 65, 50, 80, 70, 95, 85].map((h, i) => (
                <motion.span
                  key={i}
                  className="w-full rounded-t bg-gradient-to-t from-brand-500 to-fuchsia-400"
                  initial={{ height: 0 }}
                  animate={{ height: h * 0.5 }}
                  transition={{ delay: 1.5 + i * 0.06, duration: 0.6, ease: EASE_OUT }}
                />
              ))}
            </div>
            <p className="mt-2 text-lg font-bold text-white">+18% <span className="text-xs font-medium text-emerald-400">к прошлой неделе</span></p>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
