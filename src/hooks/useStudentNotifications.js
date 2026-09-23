import { useCallback, useEffect, useRef, useState } from 'react'
import {
  loadStudentNotifications,
  markStudentNotificationRead,
  userFriendlyErrorMessage,
} from '../services/api'

const shownStorageKey = 'busbuddy.notifications.shown'

export function useStudentNotifications(enabled) {
  const [notifications, setNotifications] = useState([])
  const [permission, setPermission] = useState(() => browserPermission())
  const [error, setError] = useState('')
  const shownIds = useRef(readShownIds())
  const request = useRef(null)
  const generation = useRef(0)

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
      showBrowserNotifications(next, shownIds.current)
      writeShownIds(shownIds.current)
    } catch (refreshError) {
      if (!controller.signal.aborted) setError(userFriendlyErrorMessage(refreshError, 'Notifications could not be loaded right now.'))
    } finally {
      if (request.current === controller) request.current = null
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      setNotifications([])
      return undefined
    }

    refresh()
    const interval = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      generation.current += 1
      request.current?.abort()
      request.current = null
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [enabled, refresh])

  const requestPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'unsupported'
    const nextPermission = await Notification.requestPermission()
    setPermission(nextPermission)
    return nextPermission
  }, [])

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
    requestPermission,
    markRead,
    refresh,
  }
}

function showBrowserNotifications(notifications, shownIds) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

  notifications.forEach((notification) => {
    if (notification.readAt || shownIds.has(notification.notificationId)) return
    try {
      new Notification(notification.title, {
      body: notification.body,
      tag: notification.dedupeKey,
      renotify: notification.priority === 'HIGH',
      })
      shownIds.add(notification.notificationId)
    } catch { /* Some mobile browsers only support service-worker notifications. */ }
  })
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
