import { useEffect, useMemo, useState } from 'react'
import { subscribeToBackendRealtime } from '../services/busbuddyRealtime'
import { calculateEtaMinutes, normalizeLiveBus, normalizeRoute, timeAgo } from '../utils/eta'

const liveStaleMs = 2 * 60 * 1000

const initialTrackingState = {
  code: 'waiting',
  label: 'Waiting',
  title: 'Waiting for live location',
  message: 'Listening for the assigned bus location from BusBuddy.',
}

export function useBusTracker(student, selectedBusId) {
  const activeBusId = selectedBusId || student?.busId
  const [bus, setBus] = useState(() => emptyBus(activeBusId))
  const [route, setRoute] = useState(null)
  const [connected, setConnected] = useState(false)
  const [trackingState, setTrackingState] = useState(initialTrackingState)
  const [retryToken, setRetryToken] = useState(0)

  useEffect(() => {
    if (!activeBusId) {
      setConnected(false)
      setBus(emptyBus(activeBusId))
      setTrackingState({
        code: 'no_bus_assigned',
        label: 'No bus',
        title: 'No bus selected',
        message: 'Select a bus to start receiving its live location.',
      })
      return undefined
    }

    let hasPrimaryLocation = false
    setConnected(false)
    setBus(emptyBus(activeBusId))
    setTrackingState({
      code: 'waiting',
      label: 'Waiting',
      title: `Waiting for bus ${activeBusId}`,
      message: waitingMessage(activeBusId),
    })

    const noDataTimer = window.setTimeout(() => {
      if (hasPrimaryLocation) return
      setTrackingState({
        code: 'no_location_data',
        label: 'No data',
        title: `No live location for bus ${activeBusId}`,
        message: noDataMessage(activeBusId),
      })
    }, 2600)

    const unsubscribers = []

    const handleLocation = (location, source) => {
      const nextBus = normalizeLiveBus({ ...location, busId: activeBusId })
      if (!Number.isFinite(nextBus.lat) || !Number.isFinite(nextBus.lng)) {
        setConnected(false)
        setTrackingState({
          code: 'invalid_location_data',
          label: 'Invalid data',
          title: `Invalid location data for bus ${activeBusId}`,
          message: 'The BusBuddy backend location payload must contain numeric latitude and longitude fields.',
        })
        return
      }

      hasPrimaryLocation = true
      window.clearTimeout(noDataTimer)
      setBus((current) => ({ ...current, ...nextBus }))
      setTrackingState(stateForLiveBus(nextBus, location, activeBusId, source))
      setConnected(isBusLive(nextBus, location))
    }

    const sharedHandlers = (source) => ({
      onLocation(location) {
        handleLocation(location, source)
      },
      onBus(nextBus) {
        setBus((current) => ({
          ...current,
          busId: normalizeDisplayBusId(nextBus.busNumber || nextBus.busId || activeBusId),
          routeId: nextBus.routeId || current.routeId,
          status: mergeMetadataStatus(current.status, nextBus.status),
        }))
      },
      onRoute(nextRoute) {
        setRoute(normalizeRoute(nextRoute))
      },
      onConnection(nextConnected) {
        if (source === 'backend' && !nextConnected) setConnected(false)
      },
      onError(error) {
        window.clearTimeout(noDataTimer)
        setConnected(false)
        setTrackingState({
          code: 'backend_error',
          label: 'Network error',
          title: 'BusBuddy backend connection failed',
          message:
            error.message ||
            'Check internet connection, sign in again, and verify the BusBuddy API/WebSocket URLs.',
        })
      },
    })

    unsubscribers.push(subscribeToBackendRealtime(activeBusId, student?.routeId, sharedHandlers('backend')))

    return () => {
      window.clearTimeout(noDataTimer)
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [activeBusId, student?.routeId, retryToken])

  const eta = useMemo(() => calculateEtaMinutes(bus, student), [bus, student])

  return {
    bus: { ...bus, updatedAgo: timeAgo(bus.updatedAt), statusLabel: labelForStatus(bus.status) },
    route,
    eta,
    connected,
    trackingState,
    refresh: () => setRetryToken((value) => value + 1),
  }
}

function emptyBus(busId = '') {
  return {
    busId: busId || '',
    routeId: '',
    lat: null,
    lng: null,
    speedKmh: 0,
    status: 'NO_DATA',
    updatedAt: null,
  }
}

function isBusLive(bus, rawLocation) {
  const ageMs = Date.now() - bus.updatedAt
  const rawStatus = String(rawLocation.status || '').toLowerCase()
  return rawStatus !== 'offline' && rawStatus !== 'stale' && Number.isFinite(ageMs) && ageMs <= liveStaleMs
}

function stateForLiveBus(bus, rawLocation, busId, source) {
  const ageMs = Date.now() - bus.updatedAt
  const rawStatus = String(rawLocation.status || '').toLowerCase()

  if (rawStatus === 'offline') {
    return {
      code: 'driver_offline',
      label: 'Driver offline',
      title: `Driver app is offline for bus ${busId}`,
      message: 'The last location exists, but the driver app marked this bus offline. Start the route from the driver app.',
    }
  }

  if (rawStatus === 'stale' || !Number.isFinite(ageMs) || ageMs > liveStaleMs) {
    return {
      code: 'stale_location',
      label: 'Weak signal',
      title: `Location signal is stale for bus ${busId}`,
      message: 'The student app has not received a fresh driver update in the last 2 minutes. Check driver phone internet, GPS permission, and battery restrictions.',
    }
  }

  return {
    code: 'live',
    label: 'Live',
    title: `Bus ${busId} is live`,
    message: 'Receiving live BusBuddy backend location updates.',
  }
}

function labelForStatus(status) {
  if (status === 'LIVE') return 'LIVE'
  if (status === 'STALE') return 'WEAK SIGNAL'
  if (status === 'PAUSED') return 'BUS PAUSED'
  if (status === 'COMPLETED') return 'TRIP ENDED'
  if (status === 'ACTIVE') return 'EN ROUTE'
  if (status === 'EN_ROUTE') return 'EN ROUTE'
  if (status === 'NO_DATA') return 'NO LIVE DATA'
  if (status === 'OFFLINE') return 'DRIVER OFFLINE'
  return 'WAITING FOR DRIVER'
}

function mergeMetadataStatus(currentStatus, nextStatus) {
  const normalized = String(nextStatus || '').toUpperCase()
  if (!normalized) return currentStatus
  if (normalized === 'ACTIVE' || normalized === 'ENROUTE') return 'EN_ROUTE'
  if (normalized === 'PAUSED' || normalized === 'COMPLETED' || normalized === 'ENDED' || normalized === 'OFFLINE') {
    return normalized === 'ENDED' ? 'COMPLETED' : normalized
  }
  return currentStatus === 'NO_DATA' ? normalized : currentStatus
}

function normalizeDisplayBusId(busId) {
  return String(busId || '').replace(/^bus[_-]/i, '')
}

function waitingMessage(busId) {
  return `Listening to the BusBuddy backend WebSocket for bus ${busId}.`
}

function noDataMessage(busId) {
  return `The BusBuddy backend has no usable live data for bus ${busId}. Start the route in the driver app and confirm the WebSocket is connected.`
}
