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
let refreshPromise = null
let logoutPromise = null
let authGeneration = 0

export const sessionChangedEvent = 'busbuddy:session-changed'
export const sessionExpiredEvent = 'busbuddy:session-expired'

function notifySession(event, session) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(event, { detail: session }))
}

export function isBusBuddyNativeAuth() {
  return true
}

export function setAuthToken(token) {
  if (!token) authGeneration += 1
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

// Coalesce simultaneous expired-token responses into one refresh.
backendApi.interceptors.response.use((response) => response, async (error) => {
  const config = error.config
  // A password-check failure is not an expired access token. Never refresh or
  // automatically replay this sensitive mutation.
  if (config?.url === '/auth/change-password') throw error
  if (error.response?.status !== 401 || !config || config._retried || !currentAccessToken || config.url === '/auth/logout') throw error
  config._retried = true
  const failedToken = config.headers?.Authorization
  if (failedToken === `Bearer ${currentAccessToken}`) await refreshSession()
  if (!currentAccessToken) throw error
  config.headers.Authorization = `Bearer ${currentAccessToken}`
  return backendApi(config)
})

function refreshSession() {
  if (refreshPromise) return refreshPromise
  const generation = authGeneration
  refreshPromise = publicBackendApi.post('/auth/refresh', {}).then(({ data }) => {
    if (generation !== authGeneration) throw new Error('Sign-in was cancelled. Please sign in again.')
    const session = nativeSession(data.data)
    setAuthToken(session.token)
    notifySession(sessionChangedEvent, session)
    return session
  }).catch((error) => {
    if (generation === authGeneration && [401, 403].includes(error.response?.status)) {
      setAuthToken(null)
      notifySession(sessionExpiredEvent)
    }
    throw error
  }).finally(() => { refreshPromise = null })
  return refreshPromise
}

export async function loginStudent(form) {
  await waitForPreviousSession()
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
  await waitForPreviousSession()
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

async function resumeSession(saved) {
  const generation = authGeneration
  const { data } = await backendApi.get('/auth/session')
  if (generation !== authGeneration || !currentAccessToken) {
    throw Object.assign(new Error('Sign-in was cancelled.'), { code: 'SESSION_CANCELLED' })
  }
  if (saved?.user?.userId && saved.user.userId !== data.data.user?.userId) {
    throw Object.assign(new Error('Please sign in to this account again.'), { response: { status: 403 } })
  }
  return { ...saved, ...data.data, token: currentAccessToken }
}

export async function resumeStudentSession(saved) {
  const session = await resumeSession(saved)
  if (session.user?.role !== 'STUDENT') {
    throw Object.assign(new Error('Student access is required.'), { response: { status: 403 } })
  }
  return session
}

export async function resumeAdminSession(saved) {
  const session = await resumeSession(saved)
  if (!isAdminRole(session.user?.role)) {
    throw Object.assign(new Error('Admin access is required.'), { response: { status: 403 } })
  }
  return session
}

export async function changePassword({ currentPassword, password }) {
  const { data } = await backendApi.post('/auth/change-password', { currentPassword, password })
  // Invalidates in-flight refreshes as well as the token used for this request.
  setAuthToken(null)
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('busbuddy.session')
    localStorage.removeItem('busbuddy.admin.session')
  }
  notifySession(sessionExpiredEvent)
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
  return logoutSession()
}

function waitForPreviousSession() {
  return Promise.all([refreshPromise?.catch(() => {}), logoutPromise])
}

export function logoutSession() {
  if (logoutPromise) return logoutPromise
  const token = currentAccessToken
  // Disable all authenticated traffic immediately, including during a slow logout.
  setAuthToken(null)
  const unsubscribe = typeof navigator !== 'undefined' && navigator.serviceWorker
    ? navigator.serviceWorker.getRegistration().then(async (registration) => {
      const subscription = await registration?.pushManager?.getSubscription()
      await subscription?.unsubscribe()
      const visible = await registration?.getNotifications()
      visible?.forEach((notification) => notification.close())
    }).catch(() => {}) : Promise.resolve()
  logoutPromise = Promise.all([unsubscribe, publicBackendApi.post('/auth/logout', {}, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).catch(() => {})]).finally(() => { logoutPromise = null })
  return logoutPromise
}

export async function loadPushConfig() {
  const { data } = await backendApi.get('/push/config')
  return data.data
}

export async function savePushSubscription(subscription) {
  await backendApi.post('/push/subscriptions', subscription)
}

export function userFriendlyErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const apiError = error?.response?.data?.error
  const code = String(apiError?.code || error?.code || '').toUpperCase()
  const status = Number(error?.response?.status || 0)
  const rawMessage = apiError?.message || error?.response?.data?.message || error?.message || ''

  if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
    const seconds = Number(error?.response?.headers?.['retry-after'])
    return Number.isFinite(seconds) && seconds > 0
      ? `Too many attempts. Please try again in ${Math.ceil(seconds)} seconds.`
      : 'Too many attempts. Please wait a minute before trying again.'
  }
  if (code === 'CURRENT_PASSWORD_REQUIRED') return 'Enter your current password.'
  if (code === 'INVALID_PASSWORD') return 'Your new password must be at least 8 characters.'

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

export async function loadBusLiveState(busId, options = {}) {
  return fetchData(`/buses/${encodeURIComponent(canonicalBusId(busId))}/live-state`, options)
}

export function loadBuses(options = {}) {
  return fetchData('/buses', options)
}

export function loadBus(busId, options = {}) {
  return fetchData(`/buses/${encodeURIComponent(canonicalBusId(busId))}`, options)
}

export function loadRoute(routeId, options = {}) {
  return fetchData(`/routes/${encodeURIComponent(routeId)}`, options)
}

export async function loadStudentNotifications(options = {}) {
  return fetchData('/students/me/notifications', options)
}

export async function markStudentNotificationRead(notificationId) {
  const { data } = await backendApi.patch(`/students/me/notifications/${encodeURIComponent(notificationId)}/read`, {})
  return data.data
}

export async function getBackendAuthToken(forceRefresh = false) {
  if (forceRefresh && currentAccessToken) await refreshSession()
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

async function fetchData(path, options = {}) {
  const { data } = await backendApi.get(path, options)
  return data.data
}

function canonicalBusId(busId) {
  const normalized = String(busId || '').trim()
  if (!normalized) return null
  return /^bus[_-]/i.test(normalized) ? normalized.replace(/^bus-/i, 'bus_').toLowerCase() : `bus_${normalized}`
}

function resolveBackendBaseUrl() {
  const configured = import.meta.env?.VITE_API_BASE_URL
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
