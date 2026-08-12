import { useEffect, useMemo, useState } from 'react'
import { demoBusStart, demoRoute } from '../services/demoData'
import { hasFirebaseConfig, subscribeToBus } from '../services/firebase'
import { calculateEtaMinutes, normalizeFirebaseRoute, normalizeLiveBus, timeAgo } from '../utils/eta'

export function useBusTracker(student) {
  const [bus, setBus] = useState(demoBusStart)
  const [route, setRoute] = useState(demoRoute)
  const [connected, setConnected] = useState(false)
  const [demoTick, setDemoTick] = useState(0)

  useEffect(() => {
    if (!hasFirebaseConfig || !student?.busId) {
      setConnected(false)
      return undefined
    }

    return subscribeToBus(student.busId, student.routeId, {
      onLocation(location) {
        const nextBus = normalizeLiveBus({ ...location, busId: student.busId })
        if (Number.isFinite(nextBus.lat) && Number.isFinite(nextBus.lng)) {
          setConnected(true)
          setBus((current) => ({ ...current, ...nextBus }))
        }
      },
      onBus(nextBus) {
        setConnected(true)
        setBus((current) => ({ ...current, busId: nextBus.busId || student.busId, routeId: nextBus.routeId || current.routeId, status: nextBus.status || current.status }))
      },
      onRoute(nextRoute) {
        setRoute(normalizeFirebaseRoute(nextRoute))
      },
    })
  }, [student?.busId, student?.routeId])

  useEffect(() => {
    if (hasFirebaseConfig) return undefined

    const intervalId = window.setInterval(() => {
      setDemoTick((tick) => tick + 1)
    }, 3200)

    return () => window.clearInterval(intervalId)
  }, [])

  useEffect(() => {
    if (hasFirebaseConfig) return
    const stops = demoRoute.stops
    const progress = demoTick % ((stops.length - 1) * 8)
    const segment = Math.min(stops.length - 2, Math.floor(progress / 8))
    const segmentProgress = (progress % 8) / 8
    const start = stops[segment]
    const end = stops[segment + 1]

    setBus({
      ...demoBusStart,
      lat: start.lat + (end.lat - start.lat) * segmentProgress,
      lng: start.lng + (end.lng - start.lng) * segmentProgress,
      speedKmh: 22 + segment * 4,
      updatedAt: Date.now(),
      updatedAgo: 'Just now',
    })
  }, [demoTick])

  const eta = useMemo(() => calculateEtaMinutes(bus, student), [bus, student])

  return {
    bus: { ...bus, updatedAgo: timeAgo(bus.updatedAt), statusLabel: labelForStatus(bus.status) },
    route,
    eta,
    connected,
    refreshDemo: () => setDemoTick((tick) => tick + 1),
  }
}

function labelForStatus(status) {
  if (status === 'PAUSED') return 'BUS PAUSED'
  if (status === 'COMPLETED') return 'TRIP ENDED'
  if (status === 'EN_ROUTE') return 'EN ROUTE'
  return 'BUS WAITING'
}
