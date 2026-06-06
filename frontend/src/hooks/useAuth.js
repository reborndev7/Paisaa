import { useCallback, useEffect, useState } from 'react'
import { get, post, onUnauthenticated } from '../api/client.js'

/**
 * useAuth — single source of truth for the signed-in user.
 *   status: 'loading' | 'authenticated' | 'anonymous'
 *   user:   { id, email, name, picture_url } | null
 *   logout(): destroys the session cookie + reloads to the login screen.
 */
export function useAuth() {
  const [user,   setUser]   = useState(null)
  const [status, setStatus] = useState('loading')

  const refresh = useCallback(async () => {
    try {
      const me = await get('/auth/me')
      setUser(me)
      setStatus('authenticated')
    } catch {
      setUser(null)
      setStatus('anonymous')
    }
  }, [])

  useEffect(() => {
    refresh()
    return onUnauthenticated(() => {
      setUser(null)
      setStatus('anonymous')
    })
  }, [refresh])

  const logout = useCallback(async () => {
    try { await post('/auth/logout', {}) } catch {}
    setUser(null)
    setStatus('anonymous')
  }, [])

  return { user, status, logout, refresh }
}
