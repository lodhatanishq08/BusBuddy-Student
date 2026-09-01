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

  const refresh = useCallback(async () => {
    if (!enabled) return
    try {
      const next = await loadStudentNotifications()
      setNotifications(next)
      setError('')
      showBrowserNotifications(next, shownIds.current)
      writeShownIds(shownIds.current)
    } catch (refreshError) {
      setError(userFriendlyErrorMessage(refreshError, 'Notifications could not be loaded right now.'))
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
    await markStudentNotificationRead(notificationId)
    setNotifications((current) => current.map((notification) => (
      notification.notificationId === notificationId
        ? { ...notification, readAt: new Date().toISOString() }
        : notification
    )))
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
    shownIds.add(notification.notificationId)
    new Notification(notification.title, {
      body: notification.body,
      tag: notification.dedupeKey,
      renotify: notification.priority === 'HIGH',
    })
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
  sessionStorage.setItem(shownStorageKey, JSON.stringify([...ids].slice(-100)))
}
