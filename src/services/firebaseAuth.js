import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth'
import { firebaseApp, hasFirebaseConfig } from './firebase'

const auth = hasFirebaseConfig && firebaseApp ? getAuth(firebaseApp) : null
const persistenceReady = auth
  ? setPersistence(auth, browserLocalPersistence).catch((error) => {
      console.error('Firebase Auth persistence could not be enabled', error)
    })
  : Promise.resolve()

export async function signInStudentWithFirebase(form) {
  if (!auth) throw new Error('Firebase Auth is not configured.')
  await persistenceReady
  const credential = await signInWithEmailAndPassword(auth, form.email, form.password)
  return firebaseSessionPayload(credential.user)
}

export async function registerStudentWithFirebase(form) {
  if (!auth) throw new Error('Firebase Auth is not configured.')
  await persistenceReady
  const credential = await createUserWithEmailAndPassword(auth, form.email, form.password)

  if (form.name) {
    await updateProfile(credential.user, { displayName: form.name })
  }

  return firebaseSessionPayload(credential.user)
}

export async function signOutStudentFromFirebase() {
  if (!auth) return
  await persistenceReady
  await signOut(auth)
}

export function onStudentAuthStateChanged(callback) {
  if (!auth) {
    callback(null)
    return () => {}
  }

  let unsubscribe = () => {}
  let active = true

  persistenceReady.finally(() => {
    if (!active) return
    unsubscribe = onAuthStateChanged(auth, callback)
  })

  return () => {
    active = false
    unsubscribe()
  }
}

export async function getCurrentFirebaseIdToken(forceRefresh = false) {
  if (!auth) return null
  await persistenceReady
  return auth.currentUser ? auth.currentUser.getIdToken(forceRefresh) : null
}

async function firebaseSessionPayload(user) {
  return {
    token: await user.getIdToken(),
    firebaseUser: {
      uid: user.uid,
      email: user.email,
      name: user.displayName || '',
    },
  }
}
