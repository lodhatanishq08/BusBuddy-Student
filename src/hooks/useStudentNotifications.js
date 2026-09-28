import { useCallback, useEffect, useRef, useState } from 'react'
import {
  loadStudentNotifications,
  markStudentNotificationRead,
  userFriendlyErrorMessage,
  loadPushConfig,
  savePushSubscription,
} from '../services/api'
import { notificationRegistration, pushKeyBytes, showPhoneNotifications } from '../services/phoneNotifications'

const shownStorageKey = 'busbuddy.notifications.shown'

export function useStudentNotifications(enabled) {
  const [notifications, setNotifications] = useState([])
  const [permission, setPermission] = useState(() => browserPermission())
  const [error, setError] = useState('')
  const shownIds = useRef(readShownIds())
  const request = useRef(null)
  const generation = useRef(0)
  const pushEnabled = useRef(false)
  const [permissionMessage, setPermissionMessage] = useState('')

  const configurePush = useCallback(async () => {
    const currentGeneration = generation.current
    const registration = await notificationRegistration()
    const config = await loadPushConfig()
    if (currentGeneration !== generation.current) return
    if (!config.enabled || !registration.pushManager) {
      setPermissionMessage('Phone alerts work while this app is open. Background alerts are not enabled on the server yet.')
      return
    }
    const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
      userVisibleOnly: true, applicationServerKey: pushKeyBytes(config.publicKey),
    })
    if (currentGeneration !== generation.current) return
    await savePushSubscription(subscription.toJSON())
    if (currentGeneration !== generation.current) return
    pushEnabled.current = true
    setPermissionMessage('Phone alerts are enabled.')
  }, [])

  const refresh = useCallback(async () => {
    if (!enabled || request.current || document.visibilityState === 'hidden') return
    const controller = new AbortController()
    const currentGeneration = generation.current
    request.current = controller
    try {
      const next = await loadStudentNotifications({ signal: controller.signal })
      if (controller.signal.aborted || currentGeneration !== generation.current) return
      setNotifications(next)
      setError('')
      if (!pushEnabled.current) await showPhoneNotifications(next, shownIds.current)
      writeShownIds(shownIds.current)
    } catch (refreshError) {
      if (!controller.signal.aborted) setError(userFriendlyErrorMessage(refreshError, 'Notifications could not be loaded right now.'))
    } finally {
      if (request.current === controller) request.current = null
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      pushEnabled.current = false
      setNotifications([])
      return undefined
    }

    refresh()
    if (browserPermission() === 'granted') {
      configurePush().catch((error) => setPermissionMessage(userFriendlyErrorMessage(error)))
    }
    const interval = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      generation.current += 1
      request.current?.abort()
      request.current = null
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [enabled, refresh, configurePush])

  const requestPermission = useCallback(async () => {
    try {
      if (!globalThis.isSecureContext || typeof Notification === 'undefined') {
        throw new Error('Phone alerts need HTTPS and a supported browser. Open the secure installed app to enable them.')
      }
      const nextPermission = await Notification.requestPermission()
      setPermission(nextPermission)
      if (nextPermission === 'granted') await configurePush()
      else setPermissionMessage('Allow BusBuddy notifications in your browser or phone settings to receive arrival alerts.')
      return nextPermission
    } catch (error) {
      setPermissionMessage(userFriendlyErrorMessage(error, 'Phone alerts could not be enabled. Please try again.'))
      return 'unsupported'
    }
  }, [configurePush])

  const markRead = useCallback(async (notificationId) => {
    try {
      await markStudentNotificationRead(notificationId)
      setNotifications((current) => current.map((notification) => (
      notification.notificationId === notificationId
        ? { ...notification, readAt: new Date().toISOString() }
        : notification
      )))
    } catch (readError) {
      setError(userFriendlyErrorMessage(readError, 'This notification could not be updated.'))
    }
  }, [])

  const unread = notifications.filter((notification) => !notification.readAt)

  return {
    notifications,
    latestUnread: unread[0] || null,
    unreadCount: unread.length,
    permission,
    error,
    permissionMessage,
    requestPermission,
    markRead,
    refresh,
  }
}

function browserPermission() {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission
}

function readShownIds() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(shownStorageKey) || '[]'))
  } catch {
    return new Set()
  }
}

function writeShownIds(ids) {
  try { sessionStorage.setItem(shownStorageKey, JSON.stringify([...ids].slice(-100))) } catch { /* Storage may be disabled. */ }
}
