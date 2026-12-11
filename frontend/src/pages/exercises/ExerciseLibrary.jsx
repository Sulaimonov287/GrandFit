import clsx from 'clsx'
import { Search, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, PageHeader } from '@/components/ui'
import { DemoPlayer, DemoTips } from '@/components/exercise3d/ExerciseDemo'
import { CATEGORIES, LIBRARY } from '@/components/exercise3d/motions'

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е')

/** All exercise animations: pick one on the left, watch the 3D character on the right. */
export default function ExerciseLibrary() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const id = params.get('m') || 'squat'
  const freeze = params.has('t') ? Number(params.get('t')) : undefined
  const current = LIBRARY.find((d) => d.id === id) || LIBRARY[0]

  const list = useMemo(
    () => LIBRARY.filter((d) => (cat === 'all' || d.motion.cat === cat) && (!q || norm(`${d.title} ${d.motion.muscles}`).includes(norm(q)))),
    [q, cat],
  )
  const pick = (d) => {
    setParams({ m: d.id }, { replace: true })
    if (window.innerWidth < 1024) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div>
      <PageHeader title="Упражнения 3D" description="Персонаж показывает технику: выберите упражнение, поверните модель, замедлите движение.">
        <Link to="/ai-coach" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline">
          <Sparkles className="size-4" /> Составить тренировку с AI — у каждого упражнения будет кнопка «3D»
        </Link>
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <Card className="p-3 sm:p-4">
            <DemoPlayer demo={current} freeze={freeze} />
            <div className="px-1 pt-4 pb-1">
              <h2 className="font-display text-lg font-bold text-slate-900">{current.title}</h2>
              <div className="mt-2">
                <DemoTips demo={current} />
              </div>
            </div>
          </Card>
        </div>

        <Card className="min-w-0 p-3 sm:p-4">
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти: присед, планка, бицепс…" className="input w-full pl-9" />
          </label>
          <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {[['all', 'Все'], ...CATEGORIES].map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setCat(v)}
                className={clsx('shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition', cat === v ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300')}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3 max-h-[70vh] space-y-1 overflow-y-auto pr-1">
            {list.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => pick(d)}
                className={clsx('flex w-full cursor-pointer flex-col rounded-xl px-3 py-2 text-left transition', d.id === current.id ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-slate-50')}
              >
                <span className={clsx('text-sm font-semibold', d.id === current.id ? 'text-brand-700' : 'text-slate-800')}>{d.title}</span>
                <span className="text-xs text-slate-500">{d.motion.muscles}</span>
              </button>
            ))}
            {!list.length && <p className="px-3 py-6 text-center text-sm text-slate-400">Ничего не нашлось</p>}
          </div>
        </Card>
      </div>
    </div>
  )
}
