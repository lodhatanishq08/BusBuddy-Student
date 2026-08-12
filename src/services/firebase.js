import { initializeApp } from 'firebase/app'
import { getDatabase, onValue, ref } from 'firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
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

export function subscribeToBus(busId, routeId, handlers) {
  if (!database || !busId) {
    return () => {}
  }

  const values = { busId, routeId: routeId || '' }
  const locationPath = pathFromTemplate(
    import.meta.env.VITE_FIREBASE_LOCATION_PATH_TEMPLATE || 'buses/{busId}/location',
    values,
  )
  const busPath = pathFromTemplate(
    import.meta.env.VITE_FIREBASE_BUS_PATH_TEMPLATE || 'buses/{busId}',
    values,
  )
  const routePath = pathFromTemplate(
    import.meta.env.VITE_FIREBASE_ROUTE_PATH_TEMPLATE || 'routes/{routeId}',
    values,
  )

  const unsubscribers = [
    onValue(ref(database, locationPath), (snapshot) => {
      if (snapshot.exists()) handlers.onLocation(snapshot.val())
    }),
    onValue(ref(database, busPath), (snapshot) => {
      if (snapshot.exists()) handlers.onBus(snapshot.val())
    }),
  ]

  if (routeId) {
    unsubscribers.push(
      onValue(ref(database, routePath), (snapshot) => {
        if (snapshot.exists()) handlers.onRoute(snapshot.val())
      }),
    )
  }

  return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
}

export { hasFirebaseConfig }
