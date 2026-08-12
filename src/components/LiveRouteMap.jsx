import { useEffect, useMemo, useRef, useState } from 'react'
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
const googleMapsMapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID

if (googleMapsApiKey) {
  setOptions({
    key: googleMapsApiKey,
    v: 'weekly',
    mapIds: googleMapsMapId ? [googleMapsMapId] : undefined,
  })
}

export function LiveRouteMap({ bus, targetStop, connected }) {
  if (!googleMapsApiKey) {
    return <GoogleMapsConfigRequired connected={connected} />
  }

  return <GoogleRouteMap bus={bus} targetStop={targetStop} connected={connected} />
}

function GoogleMapsConfigRequired({ connected }) {
  return (
    <div className="live-map google-map-required">
      <div className="live-badge">
        <span className={connected ? 'pulse' : 'pulse offline'} />
        {connected ? 'LIVE DATA' : 'DEMO DATA'}
      </div>
      <div className="map-required-copy">
        <strong>Google Maps API key required</strong>
        <span>Add `VITE_GOOGLE_MAPS_API_KEY` in `.env`, then restart `npm run dev`.</span>
      </div>
    </div>
  )
}

function GoogleRouteMap({ bus, targetStop, connected }) {
  const canvasRef = useRef(null)
  const mapRef = useRef(null)
  const initialCenterRef = useRef(null)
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
        const { Map } = await importLibrary('maps')
        await importLibrary('marker')
        if (cancelled || !canvasRef.current) return

        mapRef.current = new Map(canvasRef.current, {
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
    clearMapObjects(markersRef.current)

    if (targetStop?.lat && targetStop?.lng) {
      markersRef.current.stop = createMarker({
        google,
        map,
        position: { lat: targetStop.lat, lng: targetStop.lng },
        title: targetStop.name,
        className: 'gm-pin-marker',
        text: 'P',
      })
    }

    markersRef.current.bus = createMarker({
      google,
      map,
      position: { lat: bus.lat, lng: bus.lng },
      title: `Live ${bus.busId}`,
      className: 'gm-bus-marker',
      text: 'BUS',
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
      map.fitBounds(bounds, 52)
    } else {
      map.setCenter(points[0])
      map.setZoom(15)
    }
  }, [bus.busId, bus.lat, bus.lng, targetStop])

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
        {connected ? 'LIVE' : 'DEMO'}
      </div>
    </div>
  )
}

function createMarker({ google, map, position, title, className, text }) {
  const AdvancedMarkerElement = google.maps.marker?.AdvancedMarkerElement

  if (AdvancedMarkerElement && googleMapsMapId) {
    const content = document.createElement('span')
    content.className = className
    content.textContent = text
    return new AdvancedMarkerElement({ map, position, title, content })
  }

  return new google.maps.Marker({
    map,
    position,
    title,
    label: text || undefined,
  })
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
  if ('map' in marker) {
    marker.map = null
  } else {
    marker.setMap(null)
  }
}

const mapStyles = [
  {
    featureType: 'poi',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#dbeafe' }],
  },
]
