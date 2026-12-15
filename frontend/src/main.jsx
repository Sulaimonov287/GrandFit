import '@fontsource-variable/inter'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import App from './App'
import { AuthProvider } from './auth/AuthContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import { getLang, onLangChange } from './i18n'
import { startDomTranslation } from './i18n/dom'
import { PrefsProvider, usePrefs } from './prefs/PrefsProvider'
import { RealtimeProvider } from './realtime/RealtimeProvider'
import { registerServiceWorker } from './pwa/install'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => count < 1 && ![401, 403, 404].includes(error?.response?.status),
      refetchOnWindowFocus: false,
    },
  },
})

/** Re-renders the app when the language changes, so dates and numbers are formatted again. */
function LangRoot({ children }) {
  const [lang, setLang] = useState(getLang)
  useEffect(() => onLangChange(setLang), [])
  return <div key={lang} className="contents">{children}</div>
}

function ThemedToaster() {
  const { resolved } = usePrefs()
  return <Toaster position="top-right" richColors closeButton theme={resolved} toastOptions={{ style: { borderRadius: 14 } }} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PrefsProvider>
      <BrowserRouter>
        <AuthProvider>
          <RealtimeProvider>
            <MotionConfig reducedMotion="user">
              <ErrorBoundary>
                <LangRoot>
                  <App />
                </LangRoot>
              </ErrorBoundary>
            </MotionConfig>
          </RealtimeProvider>
          <ThemedToaster />
        </AuthProvider>
      </BrowserRouter>
      </PrefsProvider>
    </QueryClientProvider>
  </StrictMode>,
)

startDomTranslation()
registerServiceWorker()
