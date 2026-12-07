import { Lightbulb, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { EASE_OUT } from './motion'

const key = (id) => `gf_help_${id}`

/**
 * Dismissible "what can I do here" hint for beginners.
 *   <HelpBanner id="athletes" title="..." steps={['...', '...']} />
 */
export function HelpBanner({ id, title, steps = [], children }) {
  const [visible, setVisible] = useState(() => {
    try {
      return !localStorage.getItem(key(id))
    } catch {
      return true
    }
  })
  const dismiss = () => {
    setVisible(false)
    try {
      localStorage.setItem(key(id), '1')
    } catch {
      /* ignore */
    }
  }

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          initial={{ opacity: 0, height: 0, marginBottom: 0 }}
          animate={{ opacity: 1, height: 'auto', marginBottom: 24 }}
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          <div className="relative flex gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4 pr-12">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <Lightbulb className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{title}</p>
              {steps.length > 0 && (
                <ol className="mt-1.5 space-y-1 text-sm text-slate-700">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-200 text-[11px] font-bold text-amber-800">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              )}
              {children}
            </div>
            <button onClick={dismiss} title="Понятно, скрыть" className="absolute top-3 right-3 cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-white/60 hover:text-slate-700">
              <X className="size-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
