import axios from 'axios'

const BASE = import.meta.env.VITE_BFF_URL ?? ''

export const api = axios.create({
  baseURL: `${BASE}/api`,
  // Session cookies are HttpOnly + SameSite=None in production — we MUST send
  // them on every cross-origin request or the BFF treats us as anonymous.
  withCredentials: true,
})

// 401 propagation — any handler can subscribe to be notified when the BFF
// rejects a request as unauthenticated, so the UI can redirect to login.
const unauthListeners = new Set()
export const onUnauthenticated = (cb) => {
  unauthListeners.add(cb)
  return () => unauthListeners.delete(cb)
}

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      for (const cb of unauthListeners) {
        try { cb() } catch {}
      }
    }
    const e = err.response?.data?.error
    let msg
    if (typeof e === 'string') msg = e
    else if (e?.fieldErrors) {
      const lines = Object.entries(e.fieldErrors)
        .filter(([, arr]) => Array.isArray(arr) && arr.length)
        .map(([field, arr]) => `${field}: ${arr.join(', ')}`)
      msg = lines.length ? lines.join(' | ') : err.message
    } else if (e?.formErrors?.length) {
      msg = e.formErrors.join(', ')
    } else {
      msg = err.message
    }
    return Promise.reject(new Error(msg))
  },
)

export const get   = (url, params) => api.get(url, { params }).then(r => r.data)
export const post  = (url, data)   => api.post(url, data).then(r => r.data)
export const put   = (url, data)   => api.put(url, data).then(r => r.data)
export const del   = (url)         => api.delete(url).then(r => r.data)
export const patch = (url, data)   => api.patch(url, data).then(r => r.data)

export const upload = (url, file, { fieldName = 'file', params } = {}) => {
  const fd = new FormData()
  fd.append(fieldName, file)
  return api.post(url, fd, { params, headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data)
}

export const googleLoginUrl = () => {
  const base = BASE || ''
  return `${base}/api/auth/google`
}
