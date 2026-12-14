import { useCallback, useEffect, useRef, useState } from 'react'

const EDGE = 28

/**
 * For a row that scrolls sideways (tabs, segmented controls) on narrow screens:
 * fades the edge where more items are hidden, so the cut is visibly "scroll for more",
 * and keeps the active item in view.
 */
export function useScrollFade(activeKey) {
  const ref = useRef(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }))
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', measure)
      ro.disconnect()
    }
  }, [measure])

  // bring the selected item into view (e.g. a tab opened from a link)
  useEffect(() => {
    const el = ref.current
    const active = el?.querySelector('[aria-selected="true"]')
    if (!el || !active || el.scrollWidth <= el.clientWidth) return
    const a = active.offsetLeft
    const b = a + active.offsetWidth
    if (a < el.scrollLeft + EDGE || b > el.scrollLeft + el.clientWidth - EDGE) {
      el.scrollTo({ left: a - (el.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' })
    }
  }, [activeKey])

  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? 'transparent' : '#000'} 0, #000 ${edges.left ? EDGE : 0}px, #000 calc(100% - ${edges.right ? EDGE : 0}px), ${edges.right ? 'transparent' : '#000'} 100%)`
      : undefined

  return { ref, style: mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined }
}
