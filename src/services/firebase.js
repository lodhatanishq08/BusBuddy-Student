import { initializeApp } from 'firebase/app'
import { getDatabase, onValue, ref } from 'firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDqSegXpjynidtjNNXGSQB7utz6dFLDEW4',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'bus-driver-8ae9e.firebaseapp.com',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || 'https://bus-driver-8ae9e-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'bus-driver-8ae9e',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'bus-driver-8ae9e.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1006027688995',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1006027688995:web:ae2865acbd4284bb4e3596',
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
