import axios from 'axios'
import { getCurrentFirebaseIdToken, registerStudentWithFirebase, signInStudentWithFirebase } from './firebaseAuth'

const authProvider = (import.meta.env.VITE_AUTH_PROVIDER || 'busbuddy').toLowerCase()
const backendBaseUrl = resolveBackendBaseUrl()

const legacyApi = axios.create({
  baseURL: '/api',
  timeout: 10000,
})

const backendApi = axios.create({
  baseURL: `${backendBaseUrl}/api/v1`,
  timeout: 10000,
  withCredentials: true,
})

let currentAccessToken = ''

export function isBusBuddyNativeAuth() {
  return authProvider === 'busbuddy'
}

export function setAuthToken(token) {
  currentAccessToken = token || ''
  const bearer = currentAccessToken ? `Bearer ${currentAccessToken}` : null

  if (bearer) {
    legacyApi.defaults.headers.common.Authorization = bearer
    backendApi.defaults.headers.common.Authorization = bearer
  } else {
    delete legacyApi.defaults.headers.common.Authorization
    delete backendApi.defaults.headers.common.Authorization
  }
}

legacyApi.interceptors.request.use(async (config) => {
  if (isBusBuddyNativeAuth()) return config
  const firebaseToken = await getCurrentFirebaseIdToken()
  if (firebaseToken) {
    config.headers.Authorization = `Bearer ${firebaseToken}`
  }
  return config
})

backendApi.interceptors.request.use((config) => {
  if (currentAccessToken) {
    config.headers.Authorization = `Bearer ${currentAccessToken}`
  }
  return config
})

export async function loginStudent(form) {
  if (isBusBuddyNativeAuth()) {
    const { data } = await backendApi.post('/auth/login', {
      email: form.email,
      password: form.password,
    })
    return nativeSession(data.data)
  }

  const firebaseSession = await signInStudentWithFirebase(form)
  return completeFirebaseSession(firebaseSession.token, {})
}

export async function registerStudent(form) {
  if (isBusBuddyNativeAuth()) {
    const { data } = await backendApi.post('/auth/register', {
      name: form.name,
      email: form.email,
      password: form.password,
      studentCode: form.studentCode,
      busId: canonicalBusId(form.busId),
      routeId: 'ROUTE-CURRENT',
    })
    return nativeSession(data.data)
  }

  const firebaseSession = await registerStudentWithFirebase(form)
  return completeFirebaseSession(firebaseSession.token, {
    name: form.name,
    studentCode: form.studentCode,
    busId: form.busId,
  })
}

export async function resumeStudentSession(firebaseUser) {
  if (isBusBuddyNativeAuth()) {
    const { data } = await backendApi.post('/auth/refresh', {})
    return nativeSession(data.data)
  }

  const token = await firebaseUser.getIdToken()
  return completeFirebaseSession(token, {})
}

export async function saveStudentPreferences(updates) {
  if (isBusBuddyNativeAuth()) {
    const payload = {
      ...updates,
      busId: updates.busId ? canonicalBusId(updates.busId) : updates.busId,
    }
    const { data } = await backendApi.patch('/students/me/preferences', payload)
    return { student: data.data }
  }

  const { data } = await legacyApi.patch('/students/me/preferences', updates)
  return data
}

export async function logoutStudent() {
  if (!isBusBuddyNativeAuth()) return
  await backendApi.post('/auth/logout', {}).catch(() => {})
  setAuthToken(null)
}

export async function getBackendAuthToken(forceRefresh = false) {
  if (!isBusBuddyNativeAuth()) {
    return getCurrentFirebaseIdToken(forceRefresh)
  }

  if (!currentAccessToken || forceRefresh) {
    try {
      const nextSession = await resumeStudentSession()
      setAuthToken(nextSession.token)
    } catch {
      setAuthToken(null)
    }
  }

  return currentAccessToken || null
}

async function completeFirebaseSession(token, profile) {
  const { data } = await legacyApi.post('/auth/firebase', profile, {
    headers: { Authorization: `Bearer ${token}` },
  })
  return { ...data, token }
}

function nativeSession(data) {
  return {
    user: data.user,
    student: data.student,
    token: data.accessToken,
    tokenExpiresInSeconds: data.accessTokenExpiresInSeconds,
    refreshTokenExpiresAt: data.refreshTokenExpiresAt,
  }
}

function canonicalBusId(busId) {
  const normalized = String(busId || '').trim()
  if (!normalized) return null
  return /^bus[_-]/i.test(normalized) ? normalized.replace(/^bus-/i, 'bus_').toLowerCase() : `bus_${normalized}`
}

function resolveBackendBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL
  if (configured) return stripApiSuffix(configured)

  if (typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    throw new Error('VITE_API_BASE_URL is not configured for this deployment. Set it to your Render backend URL and redeploy the Student PWA.')
  }

  return 'http://localhost:3000'
}

function stripApiSuffix(value) {
  return value.replace(/\/+$/, '').replace(/\/api\/v1$/i, '').replace(/\/api$/i, '')
}
