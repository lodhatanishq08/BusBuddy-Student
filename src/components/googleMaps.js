import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

export const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
export const googleMapsMapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID

let configured = false

export function configureGoogleMaps() {
  if (!googleMapsApiKey || configured) return

  setOptions({
    key: googleMapsApiKey,
    v: 'weekly',
    mapIds: googleMapsMapId ? [googleMapsMapId] : undefined,
  })
  configured = true
}

export async function loadGoogleMapsLibraries(...libraries) {
  configureGoogleMaps()
  const loaded = await Promise.all(libraries.map((library) => importLibrary(library)))
  return Object.fromEntries(libraries.map((library, index) => [library, loaded[index]]))
}

export const mapStyles = [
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
