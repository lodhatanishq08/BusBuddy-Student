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
  if (config.skipAuth) {
    delete config.headers.Authorization
    return config
  }

  if (currentAccessToken) {
    config.headers.Authorization = `Bearer ${currentAccessToken}`
  }
  return config
})

export async function loginStudent(form) {
  const { data } = await backendApi.post('/auth/login', {
    email: form.email,
    password: form.password,
  }, { skipAuth: true })
  const session = nativeSession(data.data)
  if (session.user?.role !== 'STUDENT') {
    throw new Error('Use the Admin login option for this account.')
  }
  return session
}

export async function loginAdmin(form) {
  const { data } = await backendApi.post('/auth/login', {
    email: form.email,
    password: form.password,
  }, { skipAuth: true })
  const session = nativeSession(data.data)
  if (session.user?.role !== 'ADMIN') {
    throw new Error('Admin access is required.')
  }
  return session
}

export async function registerStudent(form) {
  const { data } = await backendApi.post('/auth/register', {
    name: form.name,
    email: form.email,
    password: form.password,
    studentCode: form.studentCode,
    busId: canonicalBusId(form.busId),
    routeId: 'ROUTE-CURRENT',
  }, { skipAuth: true })
  return nativeSession(data.data)
}

export async function resumeStudentSession() {
  const { data } = await backendApi.post('/auth/refresh', {}, { skipAuth: true })
  const session = nativeSession(data.data)
  if (session.user?.role !== 'STUDENT') {
    throw new Error('Student access is required.')
  }
  return session
}

export async function resumeAdminSession() {
  const { data } = await backendApi.post('/auth/refresh', {}, { skipAuth: true })
  const session = nativeSession(data.data)
  if (session.user?.role !== 'ADMIN') {
    throw new Error('Admin access is required.')
  }
  return session
}

export async function getCurrentPrincipal() {
  const { data } = await backendApi.get('/auth/me')
  return data.data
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

export async function logoutSession() {
  await backendApi.post('/auth/logout', {}).catch(() => {})
  setAuthToken(null)
}

export async function loadAdminDashboard() {
  const [buses, drivers, assignments, routes, stops, trips] = await Promise.all([
    fetchData('/buses'),
    fetchData('/drivers'),
    fetchData('/assignments'),
    fetchData('/routes'),
    fetchData('/stops'),
    fetchData('/trips'),
  ])
  const locations = await Promise.all(
    buses.map((bus) => fetchData(`/buses/${encodeURIComponent(bus.busId)}/location`).catch(() => null)),
  )

  return {
    buses,
    drivers,
    assignments,
    routes,
    stops,
    trips,
    locations: locations.filter(Boolean),
  }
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

async function fetchData(path) {
  const { data } = await backendApi.get(path)
  return data.data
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
