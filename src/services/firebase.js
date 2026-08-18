import { initializeApp } from 'firebase/app'
import { getDatabase, onValue, ref } from 'firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
}

const hasFirebaseConfig = Boolean(firebaseConfig.apiKey && firebaseConfig.databaseURL)
let firebaseApp = null
let database = null

if (hasFirebaseConfig) {
  try {
    firebaseApp = initializeApp(firebaseConfig)
    database = getDatabase(firebaseApp)
  } catch (error) {
    console.error('Firebase failed to initialize', error)
  }
}

function pathFromTemplate(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '')
}

function uniquePaths(paths) {
  return [...new Set(paths.filter(Boolean))]
}

export function subscribeToBus(busId, routeId, handlers) {
  if (!database || !busId) {
    return () => {}
  }

  const values = { busId, busKey: `bus_${busId}`, routeId: routeId || '' }
  const locationPaths = uniquePaths([
    pathFromTemplate('liveLocations/{busKey}', values),
    pathFromTemplate('liveLocations/{busId}', values),
    pathFromTemplate(import.meta.env.VITE_FIREBASE_LOCATION_PATH_TEMPLATE || 'v2/live/{busId}', values),
    pathFromTemplate('v2/live/{busId}', values),
    pathFromTemplate('buses/{busId}/location', values),
    pathFromTemplate('live/{busId}', values),
  ])
  const busPaths = uniquePaths([
    pathFromTemplate(import.meta.env.VITE_FIREBASE_BUS_PATH_TEMPLATE || 'v2/buses/{busId}', values),
    pathFromTemplate('buses/{busKey}', values),
    pathFromTemplate('buses/{busId}', values),
    pathFromTemplate('activeTrips/{busKey}', values),
    pathFromTemplate('activeTrips/{busId}', values),
  ])
  const routePath = pathFromTemplate(
    import.meta.env.VITE_FIREBASE_ROUTE_PATH_TEMPLATE || 'v2/routes/{routeId}',
    values,
  )

  const unsubscribers = locationPaths.map((locationPath) =>
    onValue(
      ref(database, locationPath),
      (snapshot) => {
        if (snapshot.exists()) {
          handlers.onLocation(snapshot.val(), locationPath)
          return
        }
        handlers.onLocationMissing?.(locationPath)
      },
      (error) => handlers.onError?.(error),
    ),
  )

  busPaths.forEach((busPath) => {
    unsubscribers.push(
      onValue(
        ref(database, busPath),
        (snapshot) => {
          if (snapshot.exists()) handlers.onBus(snapshot.val())
        },
        (error) => handlers.onError?.(error),
      ),
    )
  })

  if (routeId) {
    unsubscribers.push(
      onValue(ref(database, routePath), (snapshot) => {
        if (snapshot.exists()) handlers.onRoute(snapshot.val())
      }, (error) => handlers.onError?.(error)),
    )
  }

  return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
}

export { firebaseApp, hasFirebaseConfig }
