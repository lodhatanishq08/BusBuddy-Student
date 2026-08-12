import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, LocateFixed, Search, Trash2 } from 'lucide-react'
import { googleMapsApiKey, googleMapsMapId, loadGoogleMapsLibraries, mapStyles } from './googleMaps'
import { createOverlayMarker } from './mapMarkers'

const fallbackCenter = { lat: 24.5173906, lng: 73.7513976 }

export function MarkLocationMap({ currentLocation, currentAlias, onConfirm, saving }) {
  const canvasRef = useRef(null)
  const searchRef = useRef(null)
  const inputRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const autocompleteRef = useRef(null)
  const placesServiceRef = useRef(null)
  const searchSessionRef = useRef(null)
  const initialLocationRef = useRef(currentLocation)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [pendingPin, setPendingPin] = useState(currentLocation)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')

  useEffect(() => {
    if (currentLocation?.lat && currentLocation?.lng) {
      setPendingPin(currentLocation)
      mapRef.current?.panTo(currentLocation)
      mapRef.current?.setZoom(17)
    }
  }, [currentLocation])

  useEffect(() => {
    if (!googleMapsApiKey) return undefined
    let cancelled = false

    async function init() {
      try {
        const { maps, places } = await loadGoogleMapsLibraries('maps', 'places', 'marker')
        if (cancelled || !canvasRef.current) return

        const initialLocation = initialLocationRef.current
        const center = initialLocation || fallbackCenter
        mapRef.current = new maps.Map(canvasRef.current, {
          center,
          zoom: initialLocation ? 17 : 15,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'greedy',
          mapId: googleMapsMapId || undefined,
          styles: googleMapsMapId ? undefined : mapStyles,
        })
        mapRef.current.addListener('dragstart', () => {
          setSuggestions([])
          inputRef.current?.blur()
        })
        mapRef.current.addListener('click', () => {
          setSuggestions([])
          inputRef.current?.blur()
        })
        autocompleteRef.current = new places.AutocompleteService()
        placesServiceRef.current = new places.PlacesService(mapRef.current)
        searchSessionRef.current = new places.AutocompleteSessionToken()
        setMapReady(true)
      } catch (error) {
        setMapError(error.message || 'Google Maps failed to load.')
      }
    }

    init()

    return () => {
      cancelled = true
      detachMarker(markerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return

    detachMarker(markerRef.current)
    markerRef.current = null

    if (!pendingPin?.lat || !pendingPin?.lng) return

    markerRef.current = createOverlayMarker({
      google: window.google,
      map: mapRef.current,
      position: pendingPin,
      title: currentAlias || 'Marked bus stop',
      kind: 'stop',
    })
  }, [pendingPin, currentAlias, mapReady])

  useEffect(() => {
    if (!query.trim() || query.trim().length < 3 || !autocompleteRef.current || !searchSessionRef.current) {
      setSuggestions([])
      return undefined
    }

    const timeoutId = window.setTimeout(() => {
      autocompleteRef.current.getPlacePredictions(
        {
          input: query,
          sessionToken: searchSessionRef.current,
          componentRestrictions: { country: 'in' },
        },
        (predictions) => {
          setSuggestions(predictions || [])
        },
      )
    }, 250)

    return () => window.clearTimeout(timeoutId)
  }, [query])

  useEffect(() => {
    const closeSuggestions = (event) => {
      if (searchRef.current?.contains(event.target)) return
      setSuggestions([])
      inputRef.current?.blur()
    }

    document.addEventListener('pointerdown', closeSuggestions)
    return () => document.removeEventListener('pointerdown', closeSuggestions)
  }, [])

  const selectSuggestion = (suggestion) => {
    if (!placesServiceRef.current || !searchSessionRef.current) return

    placesServiceRef.current.getDetails(
      {
        placeId: suggestion.place_id,
        fields: ['geometry', 'name', 'formatted_address'],
        sessionToken: searchSessionRef.current,
      },
      (place) => {
        const location = place?.geometry?.location
        if (!location) return

        const nextPin = { lat: location.lat(), lng: location.lng() }
        setPendingPin(nextPin)
        setQuery(place.formatted_address || place.name || suggestion.description)
        setSuggestions([])
        mapRef.current?.panTo(nextPin)
        mapRef.current?.setZoom(18)
        searchSessionRef.current = new window.google.maps.places.AutocompleteSessionToken()
      },
    )
  }

  const markCenter = () => {
    const center = mapRef.current?.getCenter()
    if (!center) return
    const nextPin = { lat: center.lat(), lng: center.lng() }
    setPendingPin(nextPin)
    setSuggestions([])
    inputRef.current?.blur()
  }

  const deleteMarker = () => {
    setPendingPin(null)
    detachMarker(markerRef.current)
    markerRef.current = null
    setSuggestions([])
    inputRef.current?.blur()
  }

  if (!googleMapsApiKey) {
    return (
      <div className="mark-map-shell google-map-required">
        <div className="map-required-copy">
          <strong>Google Maps API key required</strong>
          <span>Add `VITE_GOOGLE_MAPS_API_KEY` in `.env`, then restart the app.</span>
        </div>
      </div>
    )
  }

  if (mapError) {
    return (
      <div className="mark-map-shell google-map-error">
        <strong>Google Maps could not load</strong>
        <span>{mapError}</span>
      </div>
    )
  }

  return (
    <section className="mark-map-shell">
      <div className="google-map-canvas" ref={canvasRef} />

      <div className="mark-search" ref={searchRef}>
        <label className="search-shell floating-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your stop..."
          />
        </label>

        {suggestions.length > 0 && (
          <div className="search-results">
            {suggestions.map((suggestion) => (
              <button type="button" key={suggestion.place_id} onClick={() => selectSuggestion(suggestion)}>
                <strong>{suggestion.structured_formatting?.main_text || suggestion.description}</strong>
                <span>{suggestion.structured_formatting?.secondary_text || suggestion.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="center-crosshair" aria-hidden="true" />

      <div className="mark-actions">
        <button className="outline-button compact" type="button" onClick={markCenter}>
          <LocateFixed size={18} />
          Mark center
        </button>
        <button className="outline-button compact danger" type="button" onClick={deleteMarker} disabled={!pendingPin}>
          <Trash2 size={18} />
          Delete
        </button>
        <button
          className="primary-button compact"
          type="button"
          disabled={!pendingPin || saving}
          onClick={() => onConfirm(pendingPin)}
        >
          <CheckCircle2 size={18} />
          Confirm
        </button>
      </div>
    </section>
  )
}

function detachMarker(marker) {
  if (!marker) return
  if (typeof marker.setMap === 'function') {
    marker.setMap(null)
    return
  }

  if ('map' in marker) marker.map = null
}
