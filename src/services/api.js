import axios from 'axios'
import { getCurrentFirebaseIdToken, registerStudentWithFirebase, signInStudentWithFirebase } from './firebaseAuth'

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
})

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`
  } else {
    delete api.defaults.headers.common.Authorization
  }
}

api.interceptors.request.use(async (config) => {
  const firebaseToken = await getCurrentFirebaseIdToken()
  if (firebaseToken) {
    config.headers.Authorization = `Bearer ${firebaseToken}`
  }
  return config
})

export async function loginStudent(form) {
  const firebaseSession = await signInStudentWithFirebase(form)
  return completeFirebaseSession(firebaseSession.token, {})
}

export async function registerStudent(form) {
  const firebaseSession = await registerStudentWithFirebase(form)
  return completeFirebaseSession(firebaseSession.token, {
    name: form.name,
    studentCode: form.studentCode,
    busId: form.busId,
  })
}

export async function resumeStudentSession(firebaseUser) {
  const token = await firebaseUser.getIdToken()
  return completeFirebaseSession(token, {})
}

export async function saveStudentPreferences(updates) {
  const { data } = await api.patch('/students/me/preferences', updates)
  return data
}

async function completeFirebaseSession(token, profile) {
  const { data } = await api.post('/auth/firebase', profile, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return { ...data, token }
}
