import clsx from 'clsx'
import { useScrollFade } from './scrollFade'

/** A horizontally scrolling row whose cut edge fades out, so it reads as "swipe for more". */
export function ScrollRow({ className, children, active }) {
  const fade = useScrollFade(active)
  return (
    <div ref={fade.ref} style={fade.style} className={clsx('overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
      {children}
    </div>
  )
}
