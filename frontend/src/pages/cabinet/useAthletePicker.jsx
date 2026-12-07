import clsx from 'clsx'
import { motion } from 'motion/react'
import { useState } from 'react'
import { useApi } from '@/api/hooks'
import { Avatar } from '@/components/ui'

/** For parents with several children: pill switcher. For athletes: their own profile. */
export function useAthletePicker() {
  const { data = [], isLoading } = useApi('cabinet', '/me/athletes')
  const [index, setIndex] = useState(0)
  const athlete = data[index]?.athlete

  const picker =
    data.length > 1 ? (
      <div className="mt-3 flex flex-wrap gap-2">
        {data.map((d, i) => (
          <button
            key={d.athlete.id}
            onClick={() => setIndex(i)}
            className={clsx('relative flex cursor-pointer items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-medium transition', i === index ? 'text-brand-800' : 'text-slate-600 hover:text-slate-900')}
          >
            {i === index && <motion.span layoutId="athlete-pick" className="absolute inset-0 rounded-full bg-brand-50 ring-1 ring-brand-200" />}
            <Avatar name={d.athlete.full_name} size="xs" className="relative" />
            <span className="relative">{d.athlete.full_name}</span>
          </button>
        ))}
      </div>
    ) : null

  return { athlete, overview: data[index], picker, isLoading, all: data }
}
