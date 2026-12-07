import clsx from 'clsx'

/**
 * GrandFit mark — flat, two colors, no glow.
 * A heavy geometric "G" with square-cut terminals; the flat gold dot is the ball
 * leaving the letter's mouth. Reads well from favicon size up to large hero use.
 */
export function LogoMark({ className, inverted = false }) {
  return (
    <svg viewBox="0 0 64 64" className={clsx('shrink-0', className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill={inverted ? '#ffffff' : '#111318'} />
      <path
        d="M43.6 22.4A14.8 14.8 0 1 0 46.8 33.6H33.2"
        fill="none"
        stroke={inverted ? '#111318' : '#ffffff'}
        strokeWidth="8.6"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <circle cx="48.6" cy="15.6" r="4.6" fill="#E3B341" />
    </svg>
  )
}

export function Logo({ dark = false, className }) {
  return (
    <div className={clsx('flex items-center gap-2.5', className)}>
      <LogoMark className="size-9" inverted={dark} />
      <span className={clsx('font-display text-[20px] leading-none font-extrabold tracking-[-0.035em]', dark ? 'text-white' : 'text-[#111318]')}>
        GrandFit
      </span>
    </div>
  )
}
