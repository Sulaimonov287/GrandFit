import { disablePush, syncPushUser } from '@/pwa/push'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, clubStore, tokenStore } from '@/api/client'
import { setCurrency } from '@/lib/format'

const AuthContext = createContext(null)

const STAFF = ['club_admin', 'manager', 'coach']
const ADMIN = ['club_admin', 'manager']

export function AuthProvider({ children }) {
  const qc = useQueryClient()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!tokenStore.get())
  const [actingClubId, setActingClubId] = useState(clubStore.get())

  const loadMe = useCallback(async () => {
    if (!tokenStore.get()) {
      setLoading(false)
      return
    }
    try {
      const { data } = await api.get('/auth/me')
      setUser(data)
      setCurrency(data.club?.currency)
    } catch {
      tokenStore.clear()
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMe()
  }, [loadMe])

  // turn notifications back on for whoever enabled them on this device before
  useEffect(() => {
    syncPushUser(user?.id)
  }, [user?.id])

  const applyToken = useCallback(
    (data) => {
      tokenStore.set(data.access_token)
      clubStore.set(null)
      setActingClubId(null)
      qc.clear()
      setUser(data.user)
      setCurrency(data.user.club?.currency)
      return data.user
    },
    [qc],
  )

  const login = useCallback(
    async (email, password) => {
      const body = new URLSearchParams({ username: email, password })
      const { data } = await api.post('/auth/login', body)
      return applyToken(data)
    },
    [applyToken],
  )

  /** «Войти через Google»: the Google button's credential; a new email gets a «Тренируюсь дома» account. */
  const loginWithGoogle = useCallback(async (credential) => applyToken((await api.post('/auth/google', { credential })).data), [applyToken])

  /** «Тренируюсь дома»: the account works right away (no club, no approval). */
  const registerHome = useCallback(async (payload) => applyToken((await api.post('/auth/register-home', payload)).data), [applyToken])

  /** Sends an application to open a club; the owner can log in after the platform admin approves it. */
  const registerClub = useCallback(async (payload) => (await api.post('/auth/register-club', payload)).data, [])

  const logout = useCallback(() => {
    disablePush({ silent: true, token: tokenStore.get() }) // a shared phone must not keep getting the previous user's notifications
    tokenStore.clear()
    qc.clear()
    setUser(null)
    setActingClubId(null)
  }, [qc])

  /** Super admin: impersonate a tenant (adds X-Club-Id header) */
  const actAsClub = useCallback(
    (clubId) => {
      clubStore.set(clubId)
      setActingClubId(clubId ? String(clubId) : null)
      qc.clear()
    },
    [qc],
  )

  const value = useMemo(() => {
    const role = user?.role
    const superActing = role === 'super_admin' && !!actingClubId
    return {
      user,
      loading,
      role,
      login,
      loginWithGoogle,
      logout,
      registerClub,
      registerHome,
      refresh: loadMe,
      actAsClub,
      actingClubId,
      isSuper: role === 'super_admin',
      isStaff: STAFF.includes(role) || superActing,
      isAdmin: ADMIN.includes(role) || superActing,
      isOwner: role === 'club_admin' || superActing,
      isCoach: role === 'coach',
      isMember: role === 'athlete' || role === 'parent',
      isHome: role === 'home_athlete', // trains on their own: plans, «Мой день», AI — no club features
    }
  }, [user, loading, login, loginWithGoogle, logout, registerClub, registerHome, loadMe, actAsClub, actingClubId])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
