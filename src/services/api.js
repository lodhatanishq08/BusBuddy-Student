import axios from 'axios'

const backendBaseUrl = resolveBackendBaseUrl()

const backendApi = axios.create({
  baseURL: `${backendBaseUrl}/api/v1`,
  timeout: 10000,
  withCredentials: true,
})

const publicBackendApi = axios.create({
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
  const { data } = await publicBackendApi.post('/auth/login', {
    email: form.email,
    password: form.password,
  })
  const session = nativeSession(data.data)
  if (session.user?.role !== 'STUDENT') {
    throw new Error('Use the Admin login option for this account.')
  }
  return session
}

export async function loginAdmin(form) {
  const { data } = await publicBackendApi.post('/auth/login', {
    email: form.email,
    password: form.password,
  })
  const session = nativeSession(data.data)
  if (!isAdminRole(session.user?.role)) {
    throw new Error('Admin access is required.')
  }
  return session
}

export async function registerStudent(form) {
  const { data } = await publicBackendApi.post('/auth/register', {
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
  const { data } = await publicBackendApi.post('/auth/refresh', {})
  const session = nativeSession(data.data)
  if (session.user?.role !== 'STUDENT') {
    throw new Error('Student access is required.')
  }
  return session
}

export async function resumeAdminSession() {
  const { data } = await publicBackendApi.post('/auth/refresh', {})
  const session = nativeSession(data.data)
  if (!isAdminRole(session.user?.role)) {
    throw new Error('Admin access is required.')
  }
  return session
}

export async function changePassword(password) {
  const { data } = await backendApi.post('/auth/change-password', { password })
  return data.data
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

export function userFriendlyErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const apiError = error?.response?.data?.error
  const code = String(apiError?.code || error?.code || '').toUpperCase()
  const status = Number(error?.response?.status || 0)
  const rawMessage = apiError?.message || error?.response?.data?.message || error?.message || ''

  if (status === 401 || code.includes('AUTH') || code.includes('TOKEN')) {
    return 'Your session has expired. Please sign in again.'
  }

  if (status === 403 || code.includes('FORBIDDEN') || code.includes('UNAUTHORIZED')) {
    return 'You do not have permission to do that.'
  }

  if (status === 404 || code.includes('NOT_FOUND')) {
    return 'The requested information is not available right now.'
  }

  if (status >= 500) {
    return 'BusBuddy is having trouble right now. Please try again shortly.'
  }

  if (error?.request && !error?.response) {
    return 'We could not reach BusBuddy. Check your internet connection and try again.'
  }

  if (rawMessage && !looksTechnical(rawMessage)) return rawMessage
  return fallback
}

export async function loadAdminDashboard() {
  return fetchData('/admin/dashboard')
}

export async function createAdminBus(form) {
  const { data } = await backendApi.post('/admin/buses', {
    displayNumber: form.displayNumber,
    displayName: form.displayName,
    routeId: form.routeId || 'ROUTE-CURRENT',
  })
  return data.data
}

export async function createAdminDriver(form) {
  const { data } = await backendApi.post('/admin/drivers', {
    displayName: form.displayName,
    email: form.email,
    password: form.password,
  })
  return data.data
}

export async function loadAdminUsers(role) {
  const query = role && role !== 'ALL' ? `?role=${encodeURIComponent(role)}` : ''
  return fetchData(`/admin/users${query}`)
}

export async function createAdminUser(form) {
  const { data } = await backendApi.post('/admin/users/admins', {
    email: form.email,
    password: form.password,
    role: form.role || 'SUB_ADMIN',
  })
  return data.data
}

export async function createAdminStudent(form) {
  const { data } = await backendApi.post('/admin/users/students', {
    name: form.name,
    email: form.email,
    password: form.password,
    studentCode: form.studentCode,
    busId: form.busId ? canonicalBusId(form.busId) : null,
    routeId: form.routeId || 'ROUTE-CURRENT',
  })
  return data.data
}

export async function updateAdminUserStatus(userId, status) {
  const { data } = await backendApi.patch(`/admin/users/${encodeURIComponent(userId)}/status`, { status })
  return data.data
}

export async function resetAdminUserPassword(userId, password) {
  const { data } = await backendApi.patch(`/admin/users/${encodeURIComponent(userId)}/password`, { password })
  return data.data
}

export async function deleteAdminUser(userId) {
  const { data } = await backendApi.delete(`/admin/users/${encodeURIComponent(userId)}`)
  return data.data
}

export async function loadStudentWhitelist() {
  return fetchData('/admin/student-whitelist')
}

export async function uploadStudentWhitelist(emails) {
  const { data } = await backendApi.post('/admin/student-whitelist', { emails })
  return data.data
}

export async function saveAdminSchedules(shift, schedules) {
  const { data } = await backendApi.patch('/admin/schedules', { shift, schedules })
  return data.data
}

export async function createAssignmentPreset(form) {
  const { data } = await backendApi.post('/admin/assignment-presets', {
    name: form.name,
    shift: form.shift,
    matches: form.matches,
  })
  return data.data
}

export async function activateAssignmentPreset(presetId) {
  const { data } = await backendApi.post(`/admin/assignment-presets/${encodeURIComponent(presetId)}/activate`, {})
  return data.data
}

export async function updateAssignmentPreset(presetId, form) {
  const { data } = await backendApi.patch(`/admin/assignment-presets/${encodeURIComponent(presetId)}`, {
    name: form.name,
    shift: form.shift,
    matches: form.matches,
  })
  return data.data
}

export async function deleteAssignmentPreset(presetId) {
  const { data } = await backendApi.delete(`/admin/assignment-presets/${encodeURIComponent(presetId)}`)
  return data.data
}

export async function loadBusLiveState(busId) {
  return fetchData(`/buses/${encodeURIComponent(canonicalBusId(busId))}/live-state`)
}

export async function loadStudentNotifications() {
  return fetchData('/students/me/notifications')
}

export async function markStudentNotificationRead(notificationId) {
  const { data } = await backendApi.patch(`/students/me/notifications/${encodeURIComponent(notificationId)}/read`, {})
  return data.data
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

export function isAdminRole(role) {
  return role === 'SUPER_ADMIN' || role === 'SUB_ADMIN' || role === 'ADMIN'
}

export function isSuperAdminRole(role) {
  return role === 'SUPER_ADMIN' || role === 'ADMIN'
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
    throw new Error('BusBuddy is not configured for this app.')
  }

  return 'http://localhost:3000'
}

function stripApiSuffix(value) {
  return value.replace(/\/+$/, '').replace(/\/api\/v1$/i, '').replace(/\/api$/i, '')
}

function looksTechnical(message) {
  return /websocket|vite_|cors|render|backend|\/api|\/ws|jwt|token|request failed|status code|route not found|internal server|failed to fetch|network error|database|postgres|mongo|sql|undefined|null/i.test(message)
}
