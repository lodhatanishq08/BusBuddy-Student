export async function notificationRegistration() {
  if (!globalThis.isSecureContext || !navigator.serviceWorker) {
    throw new Error('Phone alerts need a secure HTTPS connection. They are unavailable at this address.')
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration?.active) throw new Error('Phone alerts will be ready after the app finishes updating. Please reopen it and try again.')
  return registration
}

export function pushKeyBytes(key) {
  const encoded = key.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')), (char) => char.charCodeAt(0))
}

export async function showPhoneNotifications(notifications, shownIds) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const registration = await notificationRegistration()
  for (const notification of notifications) {
    if (notification.readAt || shownIds.has(notification.notificationId)) continue
    const createdAt = Date.parse(notification.createdAt)
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > 300_000) continue
    await registration.showNotification(notification.title, {
      body: notification.body,
      tag: notification.notificationId,
      icon: '/pwa-icon.svg',
      data: { url: '/' },
    })
    shownIds.add(notification.notificationId)
  }
}
