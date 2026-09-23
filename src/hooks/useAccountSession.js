import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isAdminRole, logoutSession, resumeAdminSession, resumeStudentSession,
  sessionChangedEvent, sessionExpiredEvent, setAuthToken,
} from '../services/api'

export function useAccountSession(accountType) {
  const key = accountType === 'admin' ? 'busbuddy.admin.session' : 'busbuddy.session'
  const [session, setSession] = useState(null)
  const currentSession = useRef(null)
  const [restoring, setRestoring] = useState(true)
  const persist = useCallback((next) => {
    currentSession.current = next
    setAuthToken(next.token)
    localStorage.setItem(key, JSON.stringify(next))
    setSession(next)
  }, [key])
  const clear = useCallback(() => {
    currentSession.current = null
    localStorage.removeItem(key)
    setSession(null)
  }, [key])
  const updateProfile = useCallback((updates, userId) => {
    const current = currentSession.current
    if (!current || current.user?.userId !== userId) return
    persist({ ...current, ...updates })
  }, [persist])

  useEffect(() => {
    let cancelled = false
    const matchesRole = (next) => accountType === 'admin' ? isAdminRole(next?.user?.role) : next?.user?.role === 'STUDENT'
    const onChanged = (event) => { if (!cancelled && matchesRole(event.detail)) persist(event.detail) }
    window.addEventListener(sessionChangedEvent, onChanged)
    window.addEventListener(sessionExpiredEvent, clear)
    let saved
    try { saved = JSON.parse(localStorage.getItem(key)) } catch { saved = null }
    if (!saved?.token || !matchesRole(saved)) {
      clear()
      setAuthToken(null)
      setRestoring(false)
    } else {
      setAuthToken(saved.token)
      const restore = accountType === 'admin' ? resumeAdminSession : resumeStudentSession
      restore().then((next) => {
        if (!cancelled) persist(next)
      }).catch(() => {
        if (!cancelled) { clear(); setAuthToken(null) }
      }).finally(() => { if (!cancelled) setRestoring(false) })
    }
    return () => {
      cancelled = true
      currentSession.current = null
      window.removeEventListener(sessionChangedEvent, onChanged)
      window.removeEventListener(sessionExpiredEvent, clear)
    }
  }, [accountType, key, persist, clear])

  const logout = useCallback(async () => {
    clear()
    await logoutSession()
  }, [clear])
  return { session, restoring, persist, updateProfile, logout }
}
