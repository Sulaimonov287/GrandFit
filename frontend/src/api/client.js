import axios from 'axios'

const TOKEN_KEY = 'gf_token'
const CLUB_KEY = 'gf_club_id' // super admin: act inside a club

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(CLUB_KEY)
  },
}

export const clubStore = {
  get: () => localStorage.getItem(CLUB_KEY),
  set: (id) => (id ? localStorage.setItem(CLUB_KEY, String(id)) : localStorage.removeItem(CLUB_KEY)),
}

export const api = axios.create({ baseURL: '/api/v1', timeout: 20000 })

api.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  const clubId = clubStore.get()
  if (clubId) config.headers['X-Club-Id'] = clubId
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error.response?.status === 401 && !error.config.url.includes('/auth/login')) {
      tokenStore.clear()
      if (!window.location.pathname.startsWith('/login')) window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

/** Human readable message from FastAPI error payloads. */
export function errorMessage(error) {
  const detail = error?.response?.data?.detail
  if (!detail) return error?.message || 'Что-то пошло не так'
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = d.loc?.filter((x) => x !== 'body').join('.')
        return field ? `${field}: ${d.msg}` : d.msg
      })
      .join('\n')
  }
  if (detail.message) {
    const conflicts = detail.conflicts?.map((c) => `«${c.title}» — ${c.reason}`).join('; ')
    return conflicts ? `${detail.message}: ${conflicts}` : detail.message
  }
  return JSON.stringify(detail)
}

/** Download a binary file (xlsx/pdf) through the authenticated client. */
export async function downloadFile(url, params, fallbackName = 'report') {
  const res = await api.get(url, { params, responseType: 'blob' })
  const disposition = res.headers['content-disposition'] || ''
  const name = disposition.match(/filename="?([^"]+)"?/)?.[1] || fallbackName
  const href = URL.createObjectURL(res.data)
  const a = Object.assign(document.createElement('a'), { href, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}
