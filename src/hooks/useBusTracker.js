import { useEffect, useMemo, useState } from 'react'
import { userFriendlyErrorMessage } from '../services/api'
import { subscribeToBackendRealtime } from '../services/busbuddyRealtime'
import { calculateEtaMinutes, normalizeLiveBus, normalizeRoute, timeAgo } from '../utils/eta'

const liveStaleMs = 2 * 60 * 1000

const initialTrackingState = {
  code: 'waiting',
  label: 'Waiting',
  title: 'Waiting for live location',
  message: 'Checking the assigned bus location.',
}

export function useBusTracker(student, selectedBusId, options = {}) {
  const enabled = options.enabled === true
  const activeBusId = enabled ? selectedBusId || student?.busId : ''
  const [bus, setBus] = useState(() => emptyBus(activeBusId))
  const [route, setRoute] = useState(null)
  const [connected, setConnected] = useState(false)
  const [trackingState, setTrackingState] = useState(initialTrackingState)
  const [retryToken, setRetryToken] = useState(0)

  useEffect(() => {
    if (!enabled) {
      setConnected(false)
      setBus(emptyBus())
      setRoute(null)
      setTrackingState(initialTrackingState)
      return undefined
    }

    if (!activeBusId) {
      setConnected(false)
      setBus(emptyBus(activeBusId))
      setRoute(null)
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
    setRoute(null)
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

    const handleLocation = (location) => {
      const nextBus = normalizeLiveBus({ ...location, busId: activeBusId })
      if (!Number.isFinite(nextBus.lat) || !Number.isFinite(nextBus.lng)) {
        setConnected(false)
        setTrackingState({
          code: 'invalid_location_data',
          label: 'Invalid data',
          title: `Invalid location data for bus ${activeBusId}`,
          message: 'The latest location update was incomplete. Please refresh in a moment.',
        })
        return
      }

      hasPrimaryLocation = true
      window.clearTimeout(noDataTimer)
      setBus((current) => ({ ...current, ...nextBus }))
      setTrackingState(stateForLiveBus(nextBus, location, activeBusId))
      setConnected(isBusLive(nextBus, location))
    }

    const sharedHandlers = (source) => ({
      onLiveState(liveState) {
        window.clearTimeout(noDataTimer)
        setTrackingState(stateForLiveState(liveState, activeBusId))
        setConnected(liveState.tripState === 'TRIP_ACTIVE' && liveState.locationState === 'LIVE')
        if (!liveState.location) {
          hasPrimaryLocation = false
          setBus(emptyBus(activeBusId))
        }
      },
      onLocation(location) {
        handleLocation(location)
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
        if (source === 'backend' && !nextConnected) {
          setConnected(false)
          setBus(emptyBus(activeBusId))
          setTrackingState({ code: 'reconnecting', label: 'Reconnecting', title: 'Reconnecting to BusBuddy', message: 'Waiting for a fresh location update.' })
        }
      },
      onError(error) {
        window.clearTimeout(noDataTimer)
        setConnected(false)
        setBus(emptyBus(activeBusId))
        setTrackingState({
          code: 'backend_error',
          label: 'Connection issue',
          title: 'Live location is temporarily unavailable',
          message: userFriendlyErrorMessage(error, 'We could not load the bus location. Please try again.'),
        })
      },
    })

    unsubscribers.push(subscribeToBackendRealtime(activeBusId, student?.routeId, sharedHandlers('backend')))

    return () => {
      window.clearTimeout(noDataTimer)
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [activeBusId, enabled, student?.routeId, retryToken])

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
    busId: displayBusId(busId),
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

function stateForLiveBus(bus, rawLocation, busId) {
  const ageMs = Date.now() - bus.updatedAt
  const rawStatus = String(rawLocation.status || '').toLowerCase()

  if (rawStatus === 'offline') {
    return {
      code: 'driver_offline',
      label: 'Location paused',
      title: `Bus ${busId} is not sharing location`,
      message: 'Live location is not available right now. Please check again shortly.',
    }
  }

  if (rawStatus === 'stale' || !Number.isFinite(ageMs) || ageMs > liveStaleMs) {
    return {
      code: 'stale_location',
      label: 'Weak signal',
      title: `Location signal is stale for bus ${busId}`,
      message: 'The latest bus update is old. It may refresh when the driver has signal again.',
    }
  }

  return {
    code: 'live',
    label: 'Live',
    title: `Bus ${busId} is live`,
    message: 'Bus location is updating now.',
  }
}

function stateForLiveState(liveState, busId) {
  const tripState = String(liveState?.tripState || '').toUpperCase()
  const locationState = String(liveState?.locationState || '').toUpperCase()
  const message = liveState?.message || ''

  if (tripState === 'NO_TRIP_SCHEDULED_NOW' || tripState === 'SHIFT_ENDED') {
    return {
      code: 'no_trip_active',
      label: 'No trip',
      title: 'No trip active',
      message: message || 'No trip is active for this bus at this hour.',
    }
  }

  if (tripState === 'WAITING_FOR_SHIFT') {
    return {
      code: 'waiting_for_shift',
      label: 'Scheduled',
      title: `Bus ${displayBusId(busId)} is scheduled later`,
      message: message || 'Tracking will start during the scheduled shift.',
    }
  }

  if (tripState === 'WAITING_FOR_DRIVER') {
    return {
      code: 'waiting_for_driver',
      label: 'Not started',
      title: `Bus ${displayBusId(busId)} has not started`,
      message: message || 'The bus has not started yet.',
    }
  }

  if (tripState === 'TRIP_COMPLETED') {
    return {
      code: 'trip_completed',
      label: 'Completed',
      title: `Bus ${displayBusId(busId)} trip completed`,
      message: message || 'The latest trip has been completed.',
    }
  }

  if (tripState === 'TRIP_ACTIVE' && locationState === 'NO_LOCATION_YET') {
    return {
      code: 'trip_active_waiting_location',
      label: 'Starting soon',
      title: `Bus ${displayBusId(busId)} trip is active`,
      message: message || 'The trip is active, but no location has been received yet.',
    }
  }

  if (tripState === 'TRIP_ACTIVE' && locationState === 'STALE') {
    return {
      code: 'stale_location',
      label: 'Weak signal',
      title: `Location signal is delayed for bus ${displayBusId(busId)}`,
      message: message || 'The trip is active, but the latest location update is delayed.',
    }
  }

  if (tripState === 'TRIP_ACTIVE' && locationState === 'OFFLINE') {
    return {
      code: 'driver_offline',
      label: 'Signal lost',
      title: `Bus ${displayBusId(busId)} location is unavailable`,
      message: message || 'The trip is active, but location updates are unavailable right now.',
    }
  }

  return initialTrackingState
}

function labelForStatus(status) {
  if (status === 'LIVE') return 'LIVE'
  if (status === 'STALE') return 'WEAK SIGNAL'
  if (status === 'PAUSED') return 'BUS PAUSED'
  if (status === 'COMPLETED') return 'TRIP ENDED'
  if (status === 'ACTIVE') return 'EN ROUTE'
  if (status === 'EN_ROUTE') return 'EN ROUTE'
  if (status === 'NO_DATA') return 'NO LIVE DATA'
  if (status === 'OFFLINE') return 'LOCATION PAUSED'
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
  return displayBusId(busId)
}

function displayBusId(busId) {
  return String(busId || '').replace(/^bus[_-]/i, '')
}

function waitingMessage(busId) {
  return `Checking live location for bus ${busId}.`
}

function noDataMessage(busId) {
  return `No live location is available for bus ${busId} right now. It may appear when the shift starts.`
}
