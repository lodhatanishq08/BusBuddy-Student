import { useEffect, useMemo, useState } from 'react'
import { hasFirebaseConfig, subscribeToBus } from '../services/firebase'
import { calculateEtaMinutes, normalizeFirebaseRoute, normalizeLiveBus, timeAgo } from '../utils/eta'

const liveStaleMs = 2 * 60 * 1000

const initialTrackingState = {
  code: 'waiting',
  label: 'Waiting',
  title: 'Waiting for live location',
  message: 'Listening for the assigned bus location from Firebase.',
}

export function useBusTracker(student) {
  const [bus, setBus] = useState(() => emptyBus(student?.busId))
  const [route, setRoute] = useState(null)
  const [connected, setConnected] = useState(false)
  const [trackingState, setTrackingState] = useState(initialTrackingState)
  const [retryToken, setRetryToken] = useState(0)

  useEffect(() => {
    if (!hasFirebaseConfig || !student?.busId) {
      setConnected(false)
      setBus(emptyBus(student?.busId))
      setTrackingState(
        !hasFirebaseConfig
          ? {
              code: 'firebase_not_configured',
              label: 'Config missing',
              title: 'Firebase is not configured',
              message: 'Add the Firebase web configuration and redeploy the student app.',
            }
          : {
              code: 'no_bus_assigned',
              label: 'No bus',
              title: 'No bus assigned',
              message: 'This student profile does not have a bus number assigned.',
            },
      )
      return undefined
    }

    let hasLocation = false
    setConnected(false)
    setBus(emptyBus(student.busId))
    setTrackingState({
      code: 'waiting',
      label: 'Waiting',
      title: `Waiting for bus ${student.busId}`,
      message: `Listening for live location at v2/live/${student.busId}.`,
    })

    const noDataTimer = window.setTimeout(() => {
      if (hasLocation) return
      setTrackingState({
        code: 'no_location_data',
        label: 'No data',
        title: `No live location for bus ${student.busId}`,
        message: `Firebase has no usable live record for bus ${student.busId}. Start the route in the driver app and write to v2/live/${student.busId}.`,
      })
    }, 2600)

    const unsubscribe = subscribeToBus(student.busId, student.routeId, {
      onLocation(location) {
        const nextBus = normalizeLiveBus({ ...location, busId: student.busId })
        if (!Number.isFinite(nextBus.lat) || !Number.isFinite(nextBus.lng)) {
          setConnected(false)
          setTrackingState({
            code: 'invalid_location_data',
            label: 'Invalid data',
            title: `Invalid location data for bus ${student.busId}`,
            message: 'The live Firebase record must contain numeric lat and lng fields.',
          })
          return
        }

        hasLocation = true
        window.clearTimeout(noDataTimer)
        setBus((current) => ({ ...current, ...nextBus }))
        setTrackingState(stateForLiveBus(nextBus, location, student.busId))
        setConnected(isBusLive(nextBus, location))
      },
      onBus(nextBus) {
        setBus((current) => ({ ...current, busId: nextBus.busId || student.busId, routeId: nextBus.routeId || current.routeId, status: nextBus.status || current.status }))
      },
      onRoute(nextRoute) {
        setRoute(normalizeFirebaseRoute(nextRoute))
      },
      onError(error) {
        window.clearTimeout(noDataTimer)
        setConnected(false)
        setTrackingState({
          code: 'firebase_error',
          label: 'Network error',
          title: 'Firebase connection failed',
          message: error.message || 'Check internet connection and Firebase Realtime Database rules.',
        })
      },
    })

    return () => {
      window.clearTimeout(noDataTimer)
      unsubscribe()
    }
  }, [student?.busId, student?.routeId, retryToken])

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
  return rawStatus !== 'offline' && Number.isFinite(ageMs) && ageMs <= liveStaleMs
}

function stateForLiveBus(bus, rawLocation, busId) {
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

  if (!Number.isFinite(ageMs) || ageMs > liveStaleMs) {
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
    message: 'Receiving live Firebase location updates.',
  }
}

function labelForStatus(status) {
  if (status === 'PAUSED') return 'BUS PAUSED'
  if (status === 'COMPLETED') return 'TRIP ENDED'
  if (status === 'EN_ROUTE') return 'EN ROUTE'
  if (status === 'NO_DATA') return 'NO LIVE DATA'
  if (status === 'OFFLINE') return 'DRIVER OFFLINE'
  return 'WAITING FOR DRIVER'
}
