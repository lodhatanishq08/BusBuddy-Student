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
  const [restoreError, setRestoreError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const retryRestore = useCallback(() => setAttempt((value) => value + 1), [])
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
    setRestoring(true)
    setRestoreError('')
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
      restore(saved).then((next) => {
        if (!cancelled) persist(next)
      }).catch((error) => {
        if (cancelled || error.code === 'SESSION_CANCELLED') return
        if ([401, 403].includes(error.response?.status)) {
          clear(); setAuthToken(null)
        } else {
          const prefix = attempt > 0 ? 'Still unable to reconnect. ' : ''
          setRestoreError(error.response?.status === 404
            ? `${prefix}BusBuddy's sign-in service is unavailable. Please contact the administrator.`
            : `${prefix}Your saved sign-in is still here. Check your connection and try again.`)
        }
      }).finally(() => { if (!cancelled) setRestoring(false) })
    }
    return () => {
      cancelled = true
      currentSession.current = null
      window.removeEventListener(sessionChangedEvent, onChanged)
      window.removeEventListener(sessionExpiredEvent, clear)
    }
  }, [accountType, key, persist, clear, attempt])

  useEffect(() => {
    if (!restoreError) return undefined
    window.addEventListener('online', retryRestore)
    return () => window.removeEventListener('online', retryRestore)
  }, [restoreError, retryRestore])

  const logout = useCallback(async () => {
    setRestoreError('')
    clear()
    await logoutSession()
  }, [clear])
  return { session, restoring, restoreError, retryRestore, persist, updateProfile, logout }
}
