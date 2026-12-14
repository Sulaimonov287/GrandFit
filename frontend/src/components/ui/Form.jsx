import clsx from 'clsx'
import { ChevronDown, Search, X } from 'lucide-react'
import { motion } from 'motion/react'
import { forwardRef, useId } from 'react'
import { SPRING } from '../motion'
import { useScrollFade } from './scrollFade'

export function Field({ label, hint, error, required, className, children }) {
  return (
    <div className={className}>
      {label && (
        <label className="label">
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  )
}

export const Input = forwardRef(function Input({ className, icon: Icon, ...props }, ref) {
  if (!Icon) return <input ref={ref} className={clsx('input', className)} {...props} />
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
      <input ref={ref} className={clsx('input pl-10', className)} {...props} />
    </div>
  )
})

export function Textarea({ className, rows = 3, ...props }) {
  return <textarea rows={rows} className={clsx('input resize-y', className)} {...props} />
}

export function Select({ options = [], placeholder, className, ...props }) {
  return (
    <div className="relative">
      <select className={clsx('input cursor-pointer appearance-none pr-9', className)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400" />
    </div>
  )
}

export function Checkbox({ label, description, checked, onChange, className }) {
  return (
    <label className={clsx('flex cursor-pointer items-start gap-3', className)}>
      <input
        type="checkbox"
        checked={!!checked}
        onChange={(e) => onChange?.(e.target.checked)}
        className="mt-0.5 size-4.5 cursor-pointer rounded border-slate-300 accent-brand-600"
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  )
}

export function Switch({ checked, onChange, label }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5">
      <button
        type="button"
        role="switch"
        aria-checked={!!checked}
        onClick={() => onChange?.(!checked)}
        className={clsx(
          'relative flex h-5.5 w-10 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200',
          checked ? 'justify-end bg-brand-600' : 'justify-start bg-slate-300',
        )}
      >
        <motion.span layout transition={SPRING} className="size-4.5 rounded-full bg-white shadow" />
      </button>
      {label && <span className="text-sm text-slate-700">{label}</span>}
    </label>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Поиск…', className }) {
  return (
    <div className={clsx('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="input h-10 py-2 pr-9 pl-10"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/** Pill-style segmented control */
export function Segmented({ value, onChange, options, size = 'md', full = false }) {
  const id = useId()
  const fade = useScrollFade(value)
  return (
    // one line that scrolls sideways on phones (no ragged second row), wraps never;
    // `full` stretches it to the row with equal buttons
    <div
      ref={fade.ref}
      style={fade.style}
      role="tablist"
      className={clsx('max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', full ? 'flex w-full' : 'inline-flex')}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'relative shrink-0 cursor-pointer rounded-lg font-medium whitespace-nowrap transition-colors',
            full && 'flex-1',
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]',
            value === o.value ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {value === o.value && (
            <motion.span layoutId={`seg-${id}`} transition={SPRING} className="absolute inset-0 rounded-lg bg-white shadow-sm ring-1 ring-slate-900/5" />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}
