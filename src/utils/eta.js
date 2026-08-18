export function calculateEtaMinutes(bus, student) {
  if (!bus?.lat || !bus?.lng || !student?.customPin?.lat || !student?.customPin?.lng) return null

  const target = student.customPin

  const distanceKm = haversine(bus.lat, bus.lng, target.lat, target.lng)
  const speed = Math.max(bus.speedKmh || 20, 8)
  return Math.max(1, Math.round((distanceKm / speed) * 60 * 1.15 + 3))
}

export function formatEtaLabel(status, eta) {
  if (status === 'COMPLETED') return 'ARRIVED'
  if (status === 'PAUSED') return 'PAUSED'
  if (!eta) return '-- MINS'
  return `${eta} MINS`
}

export function getArrivalWindow(eta) {
  if (!eta) return 'Waiting for the next live bus update'
  const now = new Date()
  const arrival = new Date(now.getTime() + eta * 60000)
  return `Expected around ${arrival.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

export function normalizeLiveBus(rawBus) {
  const rawSpeed = Number(rawBus.speedKmh ?? rawBus.speedMetersPerSecond ?? rawBus.speed ?? 0)
  const speedKmh = rawBus.speedKmh ? rawSpeed : rawSpeed * 3.6
  const updatedAt = timestampMillis(
    rawBus.updatedAt ??
      rawBus.uploadedAt ??
      rawBus.capturedAt ??
      rawBus.recordedAt ??
      rawBus.receivedAt ??
      rawBus.lastHeartbeatAt ??
      rawBus.timestamp,
  )

  return {
    busId: normalizeBusId(rawBus.busId || rawBus.busNumber || rawBus.id || ''),
    routeId: rawBus.routeId,
    lat: Number(rawBus.lat ?? rawBus.latitude),
    lng: Number(rawBus.lng ?? rawBus.longitude),
    speedKmh: Number.isFinite(speedKmh) ? speedKmh : 0,
    status: normalizeStatus(rawBus.status),
    updatedAt,
  }
}

function normalizeStatus(status) {
  if (!status) return 'EN_ROUTE'
  const normalized = String(status).toUpperCase()
  if (normalized === 'EN_ROUTE' || normalized === 'ENROUTE' || normalized === 'ACTIVE') return 'EN_ROUTE'
  if (normalized === 'PAUSED') return 'PAUSED'
  if (normalized === 'COMPLETED' || normalized === 'ENDED') return 'COMPLETED'
  return normalized
}

function timestampMillis(value) {
  if (value == null || value === '') return Date.now()
  if (typeof value === 'number') return Number.isFinite(value) ? value : Date.now()
  const numeric = Number(value)
  if (Number.isFinite(numeric)) return numeric
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

function normalizeBusId(busId) {
  return String(busId).replace(/^bus[_-]/i, '')
}

export function normalizeFirebaseRoute(rawRoute) {
  const rawStops = Array.isArray(rawRoute.stops) ? rawRoute.stops : Object.values(rawRoute.stops || {})
  return {
    id: rawRoute.id || rawRoute.routeId,
    name: rawRoute.name || 'Assigned Route',
    stops: rawStops.map((stop, index) => ({
      id: stop.id || stop.stopId || `stop-${index + 1}`,
      name: stop.name || `Stop ${index + 1}`,
      address: stop.address || '',
      lat: Number(stop.lat ?? stop.latitude),
      lng: Number(stop.lng ?? stop.longitude),
      timeLabel: stop.timeLabel || stop.arrivalTime || '',
    })),
  }
}

export function timeAgo(timestamp) {
  if (!timestamp) return 'Unknown'
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 10) return 'Just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ago`
}

function haversine(lat1, lon1, lat2, lon2) {
  const radiusKm = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return radiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function toRad(value) {
  return (value * Math.PI) / 180
}
