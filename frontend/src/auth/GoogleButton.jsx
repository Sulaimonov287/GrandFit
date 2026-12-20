import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { platform } from '@/pwa/install'
import { useAuth } from './AuthContext'

/*
 * «Войти через Google» (Google Identity Services). The button is drawn by Google itself, so it is the
 * official one; it shows only when the server has a GOOGLE_CLIENT_ID. Google refuses sign-in inside
 * app WebViews, so our Android app shell does not get it (email + password works there).
 */

let scriptPromise = null
const loadGis = () => {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://accounts.google.com/gsi/client'
      s.async = true
      s.onload = resolve
      s.onerror = () => {
        scriptPromise = null
        reject(new Error('gis'))
      }
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export function useGoogleEnabled() {
  const { data } = useApi('auth-providers', '/auth/providers', null, { staleTime: 10 * 60_000, enabled: !platform.inApp })
  return !platform.inApp && data?.google_client_id ? data.google_client_id : null
}

export function GoogleButton({ text = 'continue_with', onSignedIn }) {
  const clientId = useGoogleEnabled()
  const { loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const box = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!clientId) return
    let alive = true
    loadGis()
      .then(() => {
        if (!alive || !box.current) return
        window.google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: 'popup',
          callback: async ({ credential }) => {
            try {
              const user = await loginWithGoogle(credential)
              toast.success(`Добро пожаловать, ${user.full_name.split(' ')[0]}!`)
              if (onSignedIn) onSignedIn(user)
              else navigate('/', { replace: true })
            } catch (err) {
              toast.error(errorMessage(err))
            }
          },
        })
        const width = Math.min(400, box.current.offsetWidth || 320)
        window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', shape: 'pill', text, locale: 'ru', width, logo_alignment: 'center' })
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [clientId, loginWithGoogle, navigate, onSignedIn, text])

  if (!clientId || failed) return null
  return (
    <div>
      <div ref={box} className="flex min-h-[44px] w-full justify-center" />
      <div className="my-5 flex items-center gap-3 text-xs font-medium text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        или по email
        <span className="h-px flex-1 bg-slate-200" />
      </div>
    </div>
  )
}
