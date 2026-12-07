/**
 * Per-browser UI preferences: color theme and "simple mode" for beginners.
 * Theme is applied to <html> only while the app shell is mounted (landing/login keep their own look).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'

const PrefsContext = createContext(null)
const KEY = 'gf_prefs'

function load() {
  try {
    return { theme: 'light', simple: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { theme: 'light', simple: false }
  }
}

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(load)
  const [systemDark, setSystemDark] = useState(() => media?.matches ?? false)

  useEffect(() => {
    if (!media) return undefined
    const onChange = (e) => setSystemDark(e.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs))
    } catch {
      /* storage may be unavailable */
    }
  }, [prefs])

  const resolved = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme

  /** Change theme with a circular reveal from the clicked point (View Transitions API, graceful fallback). */
  const setTheme = useCallback((theme, event) => {
    const apply = () => flushSync(() => setPrefs((p) => ({ ...p, theme })))
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!document.startViewTransition || reduce || !document.documentElement.dataset.appShell) {
      apply()
      return
    }
    const x = event?.clientX ?? window.innerWidth - 60
    const y = event?.clientY ?? 30
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    const transition = document.startViewTransition(apply)
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 550, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' },
      )
    })
  }, [])

  const value = useMemo(
    () => ({
      theme: prefs.theme,
      resolved,
      simple: prefs.simple,
      setTheme,
      toggleTheme: (e) => setTheme(resolved === 'dark' ? 'light' : 'dark', e),
      setSimple: (simple) => setPrefs((p) => ({ ...p, simple })),
    }),
    [prefs, resolved, setTheme],
  )
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs() {
  const ctx = useContext(PrefsContext)
  if (!ctx) throw new Error('usePrefs must be used inside PrefsProvider')
  return ctx
}

/** Called by the app shell: applies the theme class to <html> while mounted. */
export function useApplyTheme() {
  const { resolved } = usePrefs()
  useEffect(() => {
    const root = document.documentElement
    root.dataset.appShell = '1'
    root.classList.toggle('dark', resolved === 'dark')
    return () => {
      root.classList.remove('dark')
      delete root.dataset.appShell
    }
  }, [resolved])
}
