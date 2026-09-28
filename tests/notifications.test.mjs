import assert from 'node:assert/strict'
import { test } from 'node:test'
import { showPhoneNotifications } from '../src/services/phoneNotifications.js'

test('mobile alerts use service-worker notifications, skip stale/read/duplicate alerts', async () => {
  const shown = []
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  globalThis.Notification = { permission: 'granted' }
  globalThis.isSecureContext = true
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: {
    getRegistration: async () => ({ active: {}, showNotification: async (...args) => shown.push(args) }),
  } } })
  try {
    const ids = new Set()
    const fresh = { notificationId: 'fresh', title: 'Bus arriving', body: 'Leave for your stop', createdAt: new Date().toISOString() }
    await showPhoneNotifications([fresh, { ...fresh, notificationId: 'old', createdAt: '2020-01-01' }, { ...fresh, notificationId: 'read', readAt: 'now' }], ids)
    await showPhoneNotifications([fresh], ids)
    assert.equal(shown.length, 1)
    assert.equal(shown[0][1].tag, 'fresh')
    globalThis.isSecureContext = false
    await assert.rejects(showPhoneNotifications([fresh], new Set()), /HTTPS/)
  } finally {
    delete globalThis.Notification
    delete globalThis.isSecureContext
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
  }
})
