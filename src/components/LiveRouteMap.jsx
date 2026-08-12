import { useEffect, useMemo, useRef, useState } from 'react'
import { googleMapsApiKey, googleMapsMapId, loadGoogleMapsLibraries, mapStyles } from './googleMaps'
import { markerOptions } from './mapMarkers'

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
        <strong>Google Maps API key required</strong>
        <span>Add `VITE_GOOGLE_MAPS_API_KEY` in `.env`, then restart `npm run dev`.</span>
      </div>
    </div>
  )
}

function GoogleRouteMap({ bus, targetStop, connected, trackingState }) {
  const canvasRef = useRef(null)
  const mapRef = useRef(null)
  const initialCenterRef = useRef(null)
  const hasFitInitialBoundsRef = useRef(false)
  const markersRef = useRef({ bus: null, stop: null, routeStops: [], routeLine: null })
  const [mapError, setMapError] = useState('')

  const center = useMemo(() => {
    if (bus?.lat && bus?.lng) return { lat: bus.lat, lng: bus.lng }
    if (targetStop?.lat && targetStop?.lng) return { lat: targetStop.lat, lng: targetStop.lng }
    return { lat: 24.5712, lng: 73.6915 }
  }, [bus?.lat, bus?.lng, targetStop?.lat, targetStop?.lng])

  if (!initialCenterRef.current) {
    initialCenterRef.current = center
  }

  useEffect(() => {
    let cancelled = false

    async function initMap() {
      try {
        const { maps } = await loadGoogleMapsLibraries('maps', 'marker')
        if (cancelled || !canvasRef.current) return

        mapRef.current = new maps.Map(canvasRef.current, {
          center: initialCenterRef.current,
          zoom: 15,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          mapId: googleMapsMapId || undefined,
          styles: googleMapsMapId ? undefined : mapStyles,
        })
      } catch (error) {
        setMapError(error.message || 'Google Maps failed to load.')
      }
    }

    initMap()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!mapRef.current || !window.google?.maps) return

    const google = window.google
    const map = mapRef.current

    if (targetStop?.lat && targetStop?.lng) {
      upsertMarker(markersRef.current, 'stop', {
        google,
        map,
        position: { lat: targetStop.lat, lng: targetStop.lng },
        title: targetStop.name,
        kind: 'stop',
      })
    } else {
      detachMarker(markersRef.current.stop)
      markersRef.current.stop = null
    }

    upsertMarker(markersRef.current, 'bus', {
      google,
      map,
      position: { lat: bus.lat, lng: bus.lng },
      title: `Live ${bus.busId}`,
      kind: 'bus',
    })

    const bounds = new google.maps.LatLngBounds()
    const points = [{ lat: bus.lat, lng: bus.lng }]
    if (targetStop?.lat && targetStop?.lng) {
      points.push({ lat: targetStop.lat, lng: targetStop.lng })
    }
    points.forEach((point) => {
      bounds.extend(point)
    })
    if (points.length > 1) {
      if (!hasFitInitialBoundsRef.current) {
        map.fitBounds(bounds, 52)
        hasFitInitialBoundsRef.current = true
      } else {
        map.panTo(points[0])
      }
    } else {
      map.panTo(points[0])
      if (!hasFitInitialBoundsRef.current) {
        map.setZoom(Math.max(map.getZoom() || 15, 15))
        hasFitInitialBoundsRef.current = true
      }
    }
  }, [bus.busId, bus.lat, bus.lng, targetStop])

  useEffect(() => () => clearMapObjects(markersRef.current), [])

  if (mapError) {
    return (
      <div className="live-map google-map-error">
        <strong>Google Maps could not load</strong>
        <span>{mapError}</span>
      </div>
    )
  }

  return (
    <div className="live-map google-live-map" aria-label="Google live bus route map">
      <div className="google-map-canvas" ref={canvasRef} />
      <div className="live-badge">
        <span className={connected ? 'pulse' : 'pulse offline'} />
        {trackingState?.label || 'Offline'}
      </div>
    </div>
  )
}

function createMarker({ google, map, position, title, kind }) {
  return new google.maps.Marker({
    map,
    position,
    title,
    ...markerOptions(kind, google),
    optimized: false,
  })
}

function upsertMarker(objects, key, options) {
  if (!objects[key]) {
    objects[key] = createMarker(options)
    return
  }

  objects[key].setPosition(options.position)
  objects[key].setTitle(options.title)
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
