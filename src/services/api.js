import axios from 'axios'

const backendBaseUrl = resolveBackendBaseUrl()

const backendApi = axios.create({
  baseURL: `${backendBaseUrl}/api/v1`,
  timeout: 10000,
  withCredentials: true,
})

let currentAccessToken = ''

export function isBusBuddyNativeAuth() {
  return true
}

export function setAuthToken(token) {
  currentAccessToken = token || ''
  const bearer = currentAccessToken ? `Bearer ${currentAccessToken}` : null

  if (bearer) {
    backendApi.defaults.headers.common.Authorization = bearer
  } else {
    delete backendApi.defaults.headers.common.Authorization
  }
}

backendApi.interceptors.request.use((config) => {
  if (currentAccessToken) {
    config.headers.Authorization = `Bearer ${currentAccessToken}`
  }
  return config
})

export async function loginStudent(form) {
  const { data } = await backendApi.post('/auth/login', {
    email: form.email,
    password: form.password,
  })
  return nativeSession(data.data)
}

export async function registerStudent(form) {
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

export async function resumeStudentSession() {
  const { data } = await backendApi.post('/auth/refresh', {})
  return nativeSession(data.data)
}

export async function saveStudentPreferences(updates) {
  const payload = {
    ...updates,
    busId: updates.busId ? canonicalBusId(updates.busId) : updates.busId,
    pinnedStopId: updates.pinnedStopId === 'custom' ? null : updates.pinnedStopId,
  }
  const { data } = await backendApi.patch('/students/me/preferences', payload)
  return { student: data.data }
}

export async function logoutStudent() {
  await backendApi.post('/auth/logout', {}).catch(() => {})
  setAuthToken(null)
}

export async function getBackendAuthToken(forceRefresh = false) {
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
