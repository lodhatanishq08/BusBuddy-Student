import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth'
import { firebaseApp, hasFirebaseConfig } from './firebase'

const auth = hasFirebaseConfig && firebaseApp ? getAuth(firebaseApp) : null

export async function signInStudentWithFirebase(form) {
  if (!auth) throw new Error('Firebase Auth is not configured.')
  const credential = await signInWithEmailAndPassword(auth, form.email, form.password)
  return firebaseSessionPayload(credential.user)
}

export async function registerStudentWithFirebase(form) {
  if (!auth) throw new Error('Firebase Auth is not configured.')
  const credential = await createUserWithEmailAndPassword(auth, form.email, form.password)

  if (form.name) {
    await updateProfile(credential.user, { displayName: form.name })
  }

  return firebaseSessionPayload(credential.user)
}

export async function signOutStudentFromFirebase() {
  if (!auth) return
  await signOut(auth)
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
