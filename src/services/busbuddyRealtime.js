import { getBackendAuthToken } from './api'

export const realtimeSource = (import.meta.env.VITE_REALTIME_SOURCE || 'websocket').toLowerCase()
export const apiBaseUrl = resolveBackendBaseUrl()
export const wsUrl = import.meta.env.VITE_WS_URL || wsUrlFromApiBase(apiBaseUrl)
const devBackendAuthToken = import.meta.env.VITE_DEV_BACKEND_AUTH_TOKEN || ''

const reconnectBaseMs = 1000
const reconnectMaxMs = 30000
const liveStatuses = new Set(['LIVE', 'STALE', 'OFFLINE'])

class BusBuddyRealtimeClient {
  constructor() {
    this.socket = null
    this.handlers = new Set()
    this.activeBusId = ''
    this.activeRouteId = ''
    this.reconnectAttempts = 0
    this.reconnectTimer = null
    this.closedByClient = false
    this.visibilityCleanup = null
  }

  subscribe(busId, routeId, handlers) {
    this.activeBusId = canonicalBusId(busId)
    this.activeRouteId = routeId || ''
    this.handlers.add(handlers)
    this.closedByClient = false

    this.installWakeListeners()
    this.loadInitialState(this.activeBusId, this.activeRouteId)
    this.connect()

    return () => {
      this.handlers.delete(handlers)
      if (this.handlers.size === 0) {
        this.stop()
      }
    }
  }

  stop() {
    this.closedByClient = true
    this.clearReconnect()
    this.visibilityCleanup?.()
    this.visibilityCleanup = null
    this.socket?.close(1000, 'Subscription stopped')
    this.socket = null
  }

  connect(forceTokenRefresh = false) {
    if (this.closedByClient || this.socket || !this.activeBusId) return
    if (typeof WebSocket === 'undefined') {
      this.emitError(new Error('WebSocket is not available in this browser.'))
      return
    }

    this.emitConnection(false)
    const socket = new WebSocket(wsUrl)
    this.socket = socket

    socket.addEventListener('open', async () => {
      try {
        const authToken = await backendAuthToken(forceTokenRefresh)
        if (!authToken) {
          this.emitError(new Error('Sign in again to authenticate the BusBuddy live connection.'))
          socket.close(1008, 'Authentication required')
          return
        }

        socket.send(
          JSON.stringify({
            type: 'client_hello',
            version: 1,
            messageId: `student_${globalThis.crypto?.randomUUID?.() || Date.now()}`,
            sentAt: new Date().toISOString(),
            payload: {
              role: 'STUDENT',
              authToken,
            },
          }),
        )
      } catch (error) {
        this.emitError(error)
        socket.close(1011, 'Authentication failed')
      }
    })

    socket.addEventListener('message', (event) => this.handleMessage(event.data))
    socket.addEventListener('close', () => this.handleClose(socket))
    socket.addEventListener('error', () => this.emitError(new Error('BusBuddy WebSocket connection failed.')))
  }

  async loadInitialState(busId, routeId) {
    try {
      const [bus, location, route] = await Promise.all([
        fetchData(`/api/v1/buses/${encodeURIComponent(busId)}`),
        fetchData(`/api/v1/buses/${encodeURIComponent(busId)}/location`).catch(() => null),
        routeId ? fetchData(`/api/v1/routes/${encodeURIComponent(routeId)}`).catch(() => null) : Promise.resolve(null),
      ])

      if (bus) this.emitBus(bus)
      if (route) this.emitRoute(route)
      if (location) this.emitLocation(location)
    } catch (error) {
      this.emitError(error)
    }
  }

  handleMessage(rawMessage) {
    let message
    try {
      message = JSON.parse(rawMessage)
    } catch {
      return
    }

    if (message.version !== 1 || typeof message.type !== 'string') return

    if (message.type === 'connection_ack') return
    if (message.type === 'ack' || message.type === 'pong') return

    if (message.type === 'error') {
      const code = message.payload?.code || 'UNKNOWN'
      this.emitError(new Error(message.payload?.message || `BusBuddy realtime error: ${code}`))
      if (code === 'AUTH_INVALID' || code === 'AUTH_EXPIRED') {
        this.reconnect(true)
      }
      return
    }

    if (message.type !== 'bus_location') return

    const location = normalizeBusLocationPayload(message.payload)
    if (!location || location.busId !== this.activeBusId) return
    this.emitLocation(location)
    this.emitConnection(location.status === 'LIVE')
  }

  handleClose(socket) {
    if (this.socket !== socket) return
    this.socket = null
    this.emitConnection(false)
    if (!this.closedByClient) this.scheduleReconnect()
  }

  reconnect(forceTokenRefresh = false) {
    this.socket?.close(1000, 'Refreshing authentication')
    this.socket = null
    this.clearReconnect()
    this.connect(forceTokenRefresh)
  }

  scheduleReconnect() {
    if (this.reconnectTimer || this.closedByClient) return
    const delayMs = Math.min(reconnectMaxMs, reconnectBaseMs * 2 ** Math.min(this.reconnectAttempts, 5))
    this.reconnectAttempts += 1
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, delayMs)
  }

  clearReconnect() {
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
  }

  installWakeListeners() {
    if (this.visibilityCleanup || typeof window === 'undefined' || typeof document === 'undefined') return

    const wake = () => {
      if (document.visibilityState === 'hidden') return
      this.loadInitialState(this.activeBusId, this.activeRouteId)
      if (!this.socket) this.connect()
    }

    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('online', wake)

    this.visibilityCleanup = () => {
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('online', wake)
    }
  }

  emitLocation(location) {
    this.reconnectAttempts = 0
    this.handlers.forEach((handler) => handler.onLocation?.(location))
  }

  emitBus(bus) {
    this.handlers.forEach((handler) => handler.onBus?.(bus))
  }

  emitRoute(route) {
    this.handlers.forEach((handler) => handler.onRoute?.(route))
  }

  emitConnection(connected) {
    this.handlers.forEach((handler) => handler.onConnection?.(connected))
  }

  emitError(error) {
    this.handlers.forEach((handler) => handler.onError?.(error))
  }
}

const client = new BusBuddyRealtimeClient()

export function subscribeToBackendRealtime(busId, routeId, handlers) {
  return client.subscribe(busId, routeId, handlers)
}

async function fetchData(path) {
  const headers = {}
  const token = await backendAuthToken()
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(`${apiBaseUrl}${path}`, { headers })
  if (!response.ok) throw new Error(`BusBuddy API request failed with ${response.status}.`)
  const body = await response.json()
  return body.data
}

async function backendAuthToken(forceRefresh = false) {
  return devBackendAuthToken || getBackendAuthToken(forceRefresh)
}

function normalizeBusLocationPayload(payload) {
  if (!payload || typeof payload !== 'object') return null
  const busId = canonicalBusId(payload.busId)
  const latitude = Number(payload.latitude)
  const longitude = Number(payload.longitude)
  const recordedAt = parseTimestamp(payload.recordedAt)
  const status = String(payload.status || '').toUpperCase()

  if (!busId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (!recordedAt || !liveStatuses.has(status)) return null

  return {
    ...payload,
    busId,
    latitude,
    longitude,
    recordedAt,
    status,
  }
}

function parseTimestamp(value) {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

export function canonicalBusId(busId) {
  const normalized = String(busId || '').trim()
  if (!normalized) return ''
  return /^bus[_-]/i.test(normalized) ? normalized.replace(/^bus-/i, 'bus_') : `bus_${normalized}`
}

function wsUrlFromApiBase(baseUrl) {
  try {
    const url = new URL(baseUrl)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = '/ws'
    url.search = ''
    return url.toString()
  } catch {
    if (typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      throw new Error('VITE_WS_URL is not configured for this deployment. Set it to your Render backend WebSocket URL and redeploy the Student PWA.')
    }

    return 'ws://localhost:3000/ws'
  }
}

function resolveBackendBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL
  if (configured) return stripApiSuffix(configured)

  if (typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    throw new Error('VITE_API_BASE_URL is not configured for this deployment. Set it to your Render backend URL and redeploy the Student PWA.')
  }

  return 'http://localhost:3000'
}

function stripApiSuffix(value) {
  return value.replace(/\/+$/, '').replace(/\/api\/v1$/i, '').replace(/\/api$/i, '')
}
