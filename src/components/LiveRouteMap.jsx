import { useEffect, useMemo, useRef, useState } from 'react'
import { googleMapsApiKey, googleMapsMapId, loadGoogleMapsLibraries, mapStyles } from './googleMaps'
import { createOverlayMarker } from './mapMarkers'
import { LocateFixed } from 'lucide-react'

const defaultTrackingZoom = 17
const routeRefreshMs = 30 * 1000
const routeMoveThresholdMeters = 120
const fallbackDestination = {
  id: 'college',
  name: import.meta.env.VITE_COLLEGE_DESTINATION_NAME || 'College destination',
  lat: Number(import.meta.env.VITE_COLLEGE_DESTINATION_LAT),
  lng: Number(import.meta.env.VITE_COLLEGE_DESTINATION_LNG),
}

export function LiveRouteMap({ bus, targetStop, connected, trackingState }) {
  if (!googleMapsApiKey) {
    return <GoogleMapsConfigRequired connected={connected} trackingState={trackingState} />
  }

  return <GoogleRouteMap bus={bus} targetStop={targetStop} connected={connected} trackingState={trackingState} />
}

function GoogleMapsConfigRequired({ connected, trackingState }) {
  return (
    <div className="live-map google-map-required">
      <div className="live-badge">
        <span className={connected ? 'pulse' : 'pulse offline'} />
        {trackingState?.label || 'Config missing'}
      </div>
      <div className="map-required-copy">
        <strong>Map is unavailable</strong>
        <span>Please try again later.</span>
      </div>
    </div>
  )
}

function GoogleRouteMap({ bus, targetStop, connected, trackingState }) {
  const canvasRef = useRef(null)
  const mapRef = useRef(null)
  const followBusRef = useRef(true)
  const initialCenterRef = useRef(null)
  const hasFitInitialBoundsRef = useRef(false)
  const markersRef = useRef({ bus: null, stop: null, routeStops: [], routeLine: null })
  const directionsRef = useRef({ service: null, renderer: null, lastRequest: null, requestId: 0 })
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [routeInfo, setRouteInfo] = useState(null)
  const [routeError, setRouteError] = useState('')
  const busId = bus?.busId
  const busLat = bus?.lat
  const busLng = bus?.lng

  useEffect(() => {
    hasFitInitialBoundsRef.current = false
    followBusRef.current = true
  }, [busId])

  const routeDestination = useMemo(() => {
    if (hasCoordinates(targetStop)) return targetStop
    if (hasCoordinates(fallbackDestination)) return fallbackDestination
    return null
  }, [targetStop])

  const busPoint = useMemo(() => {
    if (!Number.isFinite(busLat) || !Number.isFinite(busLng)) return null
    return { lat: busLat, lng: busLng }
  }, [busLat, busLng])

  const center = useMemo(() => {
    if (busPoint) return busPoint
    if (routeDestination?.lat && routeDestination?.lng) return { lat: routeDestination.lat, lng: routeDestination.lng }
    return { lat: 24.5712, lng: 73.6915 }
  }, [busPoint, routeDestination?.lat, routeDestination?.lng])

  if (!initialCenterRef.current) {
    initialCenterRef.current = center
  }

  useEffect(() => {
    let cancelled = false

    async function initMap() {
      try {
        const { maps } = await loadGoogleMapsLibraries('maps', 'marker', 'routes')
        if (cancelled || !canvasRef.current) return

        mapRef.current = new maps.Map(canvasRef.current, {
          center: initialCenterRef.current,
          zoom: defaultTrackingZoom,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'cooperative',
          mapId: googleMapsMapId || undefined,
          styles: googleMapsMapId ? undefined : mapStyles,
        })
        mapRef.current.addListener('dragstart', () => { followBusRef.current = false })

        const googleMaps = window.google?.maps || maps
        directionsRef.current.service = new googleMaps.DirectionsService()
        directionsRef.current.renderer = new googleMaps.DirectionsRenderer({
          map: mapRef.current,
          preserveViewport: true,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor: '#f6c900',
            strokeOpacity: 0.95,
            strokeWeight: 6,
          },
        })
        setMapReady(true)
      } catch (error) {
        console.warn('BusBuddy map failed to load', error)
        setMapError('Please try again later.')
      }
    }

    initMap()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return

    const google = window.google
    const map = mapRef.current

    if (routeDestination?.lat && routeDestination?.lng) {
      upsertMarker(markersRef.current, 'stop', {
        google,
        map,
        position: { lat: routeDestination.lat, lng: routeDestination.lng },
        title: routeDestination.name,
        kind: 'stop',
      })
    } else {
      detachMarker(markersRef.current.stop)
      markersRef.current.stop = null
    }

    if (!busPoint) {
      detachMarker(markersRef.current.bus)
      markersRef.current.bus = null
      hasFitInitialBoundsRef.current = false
      return
    }

    upsertMarker(markersRef.current, 'bus', {
      google,
      map,
      position: busPoint,
      title: `Live ${busId}`,
      kind: 'bus',
      label: String(busId || ''),
    })

    if (!hasFitInitialBoundsRef.current) {
      map.setCenter(busPoint)
      map.setZoom(defaultTrackingZoom)
      hasFitInitialBoundsRef.current = true
    } else if (followBusRef.current && map.getBounds() && !map.getBounds().contains(busPoint)) {
      map.panTo(busPoint)
    }
  }, [busId, busPoint, routeDestination, mapReady])

  useEffect(() => {
    if (!mapReady || !window.google?.maps || !directionsRef.current.service || !directionsRef.current.renderer) return

    if (!busPoint || !hasCoordinates(routeDestination)) {
      directionsRef.current.requestId += 1
      directionsRef.current.renderer.setDirections({ routes: [] })
      directionsRef.current.lastRequest = null
      setRouteInfo(null)
      setRouteError('')
      return
    }

    const google = window.google
    const origin = busPoint
    const destination = { lat: routeDestination.lat, lng: routeDestination.lng }
    const now = Date.now()
    const lastRequest = directionsRef.current.lastRequest

    if (!shouldRefreshRoute(lastRequest, origin, destination, now)) return

    directionsRef.current.lastRequest = { origin, destination, requestedAt: now }
    const requestId = directionsRef.current.requestId + 1
    directionsRef.current.requestId = requestId

    directionsRef.current.service.route(
      {
        origin,
        destination,
        travelMode: google.maps.TravelMode.DRIVING,
        provideRouteAlternatives: false,
      },
      (result, status) => {
        if (directionsRef.current.requestId !== requestId) return

        if (status !== google.maps.DirectionsStatus.OK || !result?.routes?.length) {
          directionsRef.current.renderer.setDirections({ routes: [] })
          setRouteInfo(null)
          setRouteError('Route details are unavailable right now.')
          return
        }

        const leg = result.routes[0]?.legs?.[0]
        directionsRef.current.renderer.setDirections(result)
        setRouteInfo({
          distance: leg?.distance?.text || '',
          duration: leg?.duration_in_traffic?.text || leg?.duration?.text || '',
          destinationName: routeDestination.name,
        })
        setRouteError('')
      },
    )
  }, [busPoint, routeDestination, mapReady])

  useEffect(() => () => {
    directionsRef.current.requestId += 1
    directionsRef.current.renderer?.setMap(null)
    clearMapObjects(markersRef.current)
    if (mapRef.current) window.google?.maps?.event?.clearInstanceListeners(mapRef.current)
  }, [])

  if (mapError) {
    return (
      <div className="live-map google-map-error">
        <strong>Map could not load</strong>
        <span>{mapError}</span>
      </div>
    )
  }

  return (
    <div className="live-map google-live-map" aria-label="Google live bus route map">
      <div className="google-map-canvas" ref={canvasRef} />
      <button className="map-recenter" type="button" aria-label="Centre on bus" title="Centre on bus" disabled={!busPoint} onClick={() => {
        followBusRef.current = true
        if (busPoint) mapRef.current?.panTo(busPoint)
      }}><LocateFixed size={22} /></button>
      <div className="live-badge">
        <span className={connected ? 'pulse' : 'pulse offline'} />
        {trackingState?.label || 'Offline'}
      </div>
      {routeInfo ? (
        <div className="route-badge" aria-label="Google route estimate">
          <strong>{routeInfo.duration || 'Route ready'}</strong>
          <span>{[routeInfo.distance, routeInfo.destinationName].filter(Boolean).join(' to ')}</span>
        </div>
      ) : routeError ? (
        <div className="route-badge route-badge-error" aria-label="Google route error">
          <strong>No route</strong>
          <span>{routeError}</span>
        </div>
      ) : null}
    </div>
  )
}

function createMarker({ google, map, position, title, kind, label }) {
  return createOverlayMarker({
    google,
    map,
    position,
    title,
    kind,
    label,
  })
}

function upsertMarker(objects, key, options) {
  if (!objects[key]) {
    objects[key] = createMarker(options)
    return
  }

  objects[key].setPosition(options.position)
  objects[key].setTitle(options.title)
  objects[key].setLabel?.(options.label)
}

function clearMapObjects(objects) {
  objects.routeLine?.setMap(null)
  objects.routeStops.forEach((marker) => detachMarker(marker))
  detachMarker(objects.stop)
  detachMarker(objects.bus)
  objects.routeStops = []
  objects.routeLine = null
  objects.stop = null
  objects.bus = null
}

function detachMarker(marker) {
  if (!marker) return
  if (typeof marker.setMap === 'function') {
    marker.setMap(null)
    return
  }

  if ('map' in marker) {
    marker.map = null
  }
}

function hasCoordinates(point) {
  return Number.isFinite(point?.lat) && Number.isFinite(point?.lng)
}

function shouldRefreshRoute(lastRequest, origin, destination, now) {
  if (!lastRequest) return true
  if (distanceMeters(lastRequest.destination, destination) > 10) return true
  if (distanceMeters(lastRequest.origin, origin) >= routeMoveThresholdMeters) return true
  return now - lastRequest.requestedAt >= routeRefreshMs
}

function distanceMeters(a, b) {
  if (!hasCoordinates(a) || !hasCoordinates(b)) return Number.POSITIVE_INFINITY

  const radiusMeters = 6371000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2

  return 2 * radiusMeters * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

function toRad(value) {
  return (value * Math.PI) / 180
}
