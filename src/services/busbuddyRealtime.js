import { getBackendAuthToken, loadBus, loadBusLiveState, loadRoute } from './api.js'

export const apiBaseUrl = (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000')
  .replace(/\/+$/, '').replace(/\/api(?:\/v1)?$/i, '')
export const wsUrl = import.meta.env?.VITE_WS_URL || `${apiBaseUrl.replace(/^http/, 'ws')}/ws`

export class BusBuddyRealtimeClient {
  constructor() {
    this.socket = null
    this.handlers = null
    this.controller = null
    this.reconnectTimer = null
    this.pollTimer = null
    this.heartbeatTimer = null
    this.reconnectAttempts = 0
    this.authRetried = false
    this.authBlocked = false
    this.connecting = false
    this.stateRequest = null
    this.hasStateEvents = false
  }

  subscribe(busId, routeId, handlers) {
    this.stop()
    this.activeBusId = canonicalBusId(busId)
    if (!this.activeBusId) return () => {}
    this.handlers = handlers
    this.controller = new AbortController()
    const signal = this.controller.signal
    this.authBlocked = false
    this.authRetried = false
    this.reconnectAttempts = 0
    this.lastWakeAt = 0
    this.start(signal, routeId)
    return () => this.stop()
  }

  async start(signal, routeId) {
    try {
      const token = await getBackendAuthToken()
      if (signal.aborted) return
      if (!token) return this.blockAuthentication()
      const bus = await loadBus(this.activeBusId, { signal })
      if (signal.aborted) return
      this.handlers?.onBus?.(bus)
      const actualRouteId = bus.routeId || routeId
      if (actualRouteId) {
        loadRoute(actualRouteId, { signal }).then((route) => {
          if (!signal.aborted) this.handlers?.onRoute?.(route)
        }).catch(() => {})
      }
      this.refreshState(signal)
      this.connect(signal)
      // Fallback for older backends and broken sockets; never poll per GPS message.
      this.pollTimer = setInterval(() => {
        if (!this.authBlocked && (!this.hasStateEvents || !this.socket) && !this.hidden()) this.refreshState(signal)
      }, 30000)
      this.wake = () => {
        if (signal.aborted || this.authBlocked || this.hidden() || Date.now() - this.lastWakeAt < 5000) return
        this.lastWakeAt = Date.now()
        this.refreshState(signal)
        if (!this.reconnectTimer) this.connect(signal)
      }
      globalThis.document?.addEventListener('visibilitychange', this.wake)
      globalThis.window?.addEventListener('online', this.wake)
    } catch (error) {
      if (!signal.aborted) {
        if ([401, 403].includes(error.response?.status)) return this.blockAuthentication()
        this.handlers?.onError?.(error)
        if (error.response?.status !== 404) {
          this.startupTimer = setTimeout(() => {
            if (!signal.aborted && !this.authBlocked) this.start(signal, routeId)
          }, 30000)
        }
      }
    }
  }

  hidden() { return globalThis.document?.visibilityState === 'hidden' }

  async refreshState(signal) {
    if (signal.aborted || this.authBlocked || this.stateRequest) return
    const revision = this.stateRevision || 0
    const request = loadBusLiveState(this.activeBusId, { signal })
    this.stateRequest = request
    try {
      const state = await request
      if (!signal.aborted && revision === (this.stateRevision || 0)) this.emitState(state)
    } catch (error) {
      if (!signal.aborted) this.handlers?.onError?.(error)
    } finally {
      if (this.stateRequest === request) this.stateRequest = null
    }
  }

  async connect(signal, forceRefresh = false) {
    if (signal.aborted || this.authBlocked || this.socket || this.connecting) return
    this.connecting = true
    try {
      const token = await getBackendAuthToken(forceRefresh)
      if (signal.aborted) return
      if (!token) return this.blockAuthentication()
      const socket = new WebSocket(wsUrl)
      this.socket = socket
      this.hasStateEvents = false
      this.lastMessageAt = Date.now()
      const current = () => !signal.aborted && this.socket === socket
      socket.addEventListener('open', () => {
        if (!current()) return
        socket.send(JSON.stringify({
          type: 'client_hello', version: 1,
          messageId: `viewer_${globalThis.crypto?.randomUUID?.() || Date.now()}`,
          sentAt: new Date().toISOString(),
          payload: { role: 'STUDENT', authToken: token, busId: this.activeBusId },
        }))
        this.heartbeatTimer = setInterval(() => {
          if (!current()) return
          if (Date.now() - this.lastMessageAt > 45000) { socket.close(4000, 'Connection timed out'); return }
          socket.send(JSON.stringify({ type: 'ping', version: 1, messageId: `ping_${Date.now()}`, sentAt: new Date().toISOString(), payload: {} }))
        }, 20000)
      })
      socket.addEventListener('message', (event) => {
        if (!current()) return
        this.lastMessageAt = Date.now()
        this.handleMessage(event.data, signal)
      })
      socket.addEventListener('close', () => {
        if (!current()) return
        this.socket = null
        clearInterval(this.heartbeatTimer)
        this.handlers?.onConnection?.(false)
        this.scheduleReconnect(signal)
      })
      socket.addEventListener('error', () => {
        if (current()) this.handlers?.onError?.(new Error('Live location is temporarily unavailable.'))
      })
    } catch (error) {
      if (!signal.aborted) {
        if ([401, 403].includes(error.response?.status)) this.blockAuthentication()
        else { this.handlers?.onError?.(error); this.scheduleReconnect(signal) }
      }
    } finally { this.connecting = false }
  }

  handleMessage(raw, signal) {
    let message
    try { message = JSON.parse(raw) } catch { return }
    if (message.version !== 1) return
    if (message.type === 'ack' && message.payload?.role) {
      this.reconnectAttempts = 0
      this.authRetried = false
    }
    if (message.type === 'bus_live_state' && message.payload?.busId === this.activeBusId) {
      this.hasStateEvents = true
      this.stateRevision = (this.stateRevision || 0) + 1
      this.emitState(message.payload)
    }
    // Legacy bus_location frames are intentionally not turned into HTTP requests.
    if (message.type !== 'error') return
    const code = message.payload?.code
    if (['AUTH_INVALID', 'AUTH_EXPIRED', 'AUTH_REQUIRED'].includes(code)) {
      if (this.authRetried) return this.blockAuthentication()
      this.authRetried = true
      this.disconnect()
      this.connect(signal, true)
    } else if (code === 'FORBIDDEN') this.blockAuthentication()
    else this.handlers?.onError?.(new Error('Live location is temporarily unavailable.'))
  }

  emitState(state) {
    this.handlers?.onLiveState?.(state)
    // Never fall back to raw GPS if the server hides an ended/out-of-shift trip.
    if (state.tripState === 'TRIP_ACTIVE' && state.withinShiftWindow && state.location) {
      this.handlers?.onLocation?.({ ...state.location, status: state.locationState })
    }
  }

  blockAuthentication() {
    this.authBlocked = true
    this.disconnect()
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.handlers?.onError?.(new Error('Your session has expired. Please sign in again.'))
  }

  scheduleReconnect(signal) {
    if (signal.aborted || this.authBlocked || this.reconnectTimer) return
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.reconnectAttempts++, 5))
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.connect(signal) }, delay)
  }

  disconnect() {
    const socket = this.socket
    this.socket = null
    clearInterval(this.heartbeatTimer)
    socket?.close(1000, 'Subscription ended')
  }

  stop() {
    this.controller?.abort()
    this.handlers = null
    clearTimeout(this.reconnectTimer)
    clearTimeout(this.startupTimer)
    clearInterval(this.pollTimer)
    this.reconnectTimer = null
    this.stateRequest = null
    this.disconnect()
    globalThis.document?.removeEventListener('visibilitychange', this.wake)
    globalThis.window?.removeEventListener('online', this.wake)
  }
}

export function subscribeToBackendRealtime(busId, routeId, handlers) {
  return new BusBuddyRealtimeClient().subscribe(busId, routeId, handlers)
}

export function canonicalBusId(busId) {
  const normalized = String(busId || '').trim().toLowerCase()
  if (!normalized) return ''
  return /^bus[_-]/i.test(normalized) ? normalized.replace(/^bus-/, 'bus_') : `bus_${normalized}`
}
