import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import axios from 'axios'

let calls = []
let reply
axios.defaults.adapter = async (config) => {
  calls.push(config)
  return { status: 200, statusText: 'OK', headers: {}, config, data: { data: await reply(config) } }
}
const api = await import('../src/services/api.js')
const { BusBuddyRealtimeClient } = await import('../src/services/busbuddyRealtime.js')
const state = { busId: 'bus_14', tripState: 'NO_TRIP_SCHEDULED_NOW', locationState: 'HIDDEN', withinShiftWindow: false, location: null }
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise(setImmediate) }

class Socket extends EventTarget {
  static instances = []
  constructor() { super(); this.sent = []; Socket.instances.push(this) }
  send(raw) { this.sent.push(JSON.parse(raw)) }
  close(code) { assert.ok(code === 1000 || (code >= 3000 && code <= 4999)); this.dispatchEvent(new Event('close')) }
  message(type, payload) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type, version: 1, payload }) })) }
}
let clients = []
beforeEach(() => {
  calls = []; Socket.instances = []; globalThis.WebSocket = Socket
  api.setAuthToken('test-access')
  reply = async (config) => config.url.endsWith('/live-state') ? state : { busId: 'bus_14', routeId: null }
})
afterEach(() => { clients.forEach((client) => client.stop()); clients = []; api.setAuthToken(null) })
function subscribe(handlers = {}) {
  const client = new BusBuddyRealtimeClient(); clients.push(client)
  client.subscribe('14', null, handlers)
  return client
}

test('logged-out tracking starts no HTTP requests, refreshes, or sockets', async () => {
  api.setAuthToken(null)
  subscribe()
  await flush()
  assert.equal(calls.length, 0)
  assert.equal(Socket.instances.length, 0)
})

test('GPS frames do not multiply HTTP requests; selected-bus state is consumed directly', async () => {
  const states = []
  subscribe({ onLiveState: (value) => states.push(value) })
  await flush()
  const socket = Socket.instances[0]
  socket.dispatchEvent(new Event('open'))
  assert.equal(socket.sent[0].payload.busId, 'bus_14')
  for (let i = 0; i < 100; i++) socket.message('bus_location', { busId: 'bus_14' })
  socket.message('bus_live_state', { ...state, busId: 'bus_9' })
  socket.message('bus_live_state', state)
  await flush()
  assert.equal(calls.filter((request) => request.url.endsWith('/live-state')).length, 1)
  assert.equal(states.length, 2)
})

test('unsubscribe cancels pending bus data and cannot reopen a socket', async () => {
  let release
  reply = () => new Promise((resolve) => { release = resolve })
  let updates = 0
  const client = subscribe({ onBus: () => updates++ })
  await flush()
  client.stop()
  release({ busId: 'bus_14' })
  await flush()
  assert.equal(updates, 0)
  assert.equal(Socket.instances.length, 0)
})

test('new socket state cannot be overwritten by a late initial snapshot', async () => {
  let release
  reply = (config) => config.url.endsWith('/live-state') ? new Promise((resolve) => { release = resolve }) : { busId: 'bus_14' }
  const states = []
  subscribe({ onLiveState: (value) => states.push(value) })
  await flush()
  Socket.instances[0].message('bus_live_state', { ...state, tripState: 'SHIFT_ENDED' })
  release(state)
  await flush()
  assert.deepEqual(states.map((value) => value.tripState), ['SHIFT_ENDED'])
})

test('hidden trip state never emits old coordinates as live', async () => {
  let locations = 0
  subscribe({ onLocation: () => locations++ })
  await flush()
  Socket.instances[0].message('bus_live_state', { ...state, location: { latitude: 24, longitude: 73 } })
  assert.equal(locations, 0)
})

test('simultaneous token refreshes share one request', async () => {
  reply = async () => ({ user: { role: 'STUDENT' }, accessToken: 'refreshed' })
  const sessions = await Promise.all([api.getBackendAuthToken(true), api.getBackendAuthToken(true), api.getBackendAuthToken(true)])
  assert.equal(calls.filter((request) => request.url === '/auth/refresh').length, 1)
  assert.equal(sessions[0], 'refreshed')
})

test('a delayed refresh cannot restore authentication after logout', async () => {
  let release
  reply = (config) => config.url === '/auth/refresh' ? new Promise((resolve) => { release = resolve }) : {}
  const refresh = api.getBackendAuthToken(true)
  const rejection = assert.rejects(refresh)
  await flush()
  await api.logoutSession()
  release({ user: { role: 'STUDENT' }, accessToken: 'obsolete' })
  await rejection
  assert.equal(await api.getBackendAuthToken(), null)
})

test('a delayed saved-session validation cannot undo logout', async () => {
  let release
  reply = (config) => config.url === '/auth/session' ? new Promise((resolve) => { release = resolve }) : {}
  const restore = api.resumeStudentSession({ user: { userId: 'student' } })
  const rejection = assert.rejects(restore, { code: 'SESSION_CANCELLED' })
  await flush()
  await api.logoutSession()
  release({ user: { userId: 'student', role: 'STUDENT' } })
  await rejection
  assert.equal(await api.getBackendAuthToken(), null)
})

test('saved-session restore validates the server profile without refreshing a valid token', async () => {
  reply = () => ({ user: { userId: 'student', role: 'STUDENT' }, student: { name: 'Current name' } })
  const session = await api.resumeStudentSession({ token: 'test-access', user: { userId: 'student' } })
  assert.equal(session.student.name, 'Current name')
  assert.deepEqual(calls.map((call) => call.url), ['/auth/session'])
  await assert.rejects(api.resumeStudentSession({ user: { userId: 'different-user' } }))
})

test('failed initial metadata load retries slowly and unsubscribe cancels retries', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  reply = () => { throw new Error('Network unavailable') }
  const client = subscribe()
  await flush()
  assert.equal(calls.length, 1)
  context.mock.timers.tick(29000)
  await flush()
  assert.equal(calls.length, 1)
  reply = (config) => config.url.endsWith('/live-state') ? state : { busId: 'bus_14' }
  context.mock.timers.tick(1000)
  await flush()
  assert.equal(Socket.instances.length, 1)
  client.stop()
  const stoppedCalls = calls.length
  context.mock.timers.tick(60000)
  await flush()
  assert.equal(calls.length, stoppedCalls)
})

test('slow logout disables tracking immediately and completes before the next login', async () => {
  let finishLogout
  reply = (config) => config.url === '/auth/logout'
    ? new Promise((resolve) => { finishLogout = resolve })
    : { user: { role: 'STUDENT' }, accessToken: 'new-session' }
  const logout = api.logoutSession()
  await flush()
  assert.equal(await api.getBackendAuthToken(), null)
  const login = api.loginStudent({ email: 'student@example.edu', password: 'test-only' })
  await flush()
  assert.equal(calls.filter((request) => request.url === '/auth/login').length, 0)
  finishLogout({})
  await logout
  assert.equal((await login).token, 'new-session')
})

test('password change sends both fields, clears authentication and cancels a late refresh', async () => {
  let finishRefresh
  reply = (config) => config.url === '/auth/refresh'
    ? new Promise((resolve) => { finishRefresh = resolve }) : { userId: 'student', mustChangePassword: false }
  const refresh = api.getBackendAuthToken(true)
  const rejectedRefresh = assert.rejects(refresh)
  await flush()
  await api.changePassword({ currentPassword: 'temporary-test', password: 'replacement-test' })
  const request = calls.find((call) => call.url === '/auth/change-password')
  assert.deepEqual(JSON.parse(request.data), { currentPassword: 'temporary-test', password: 'replacement-test' })
  assert.equal(await api.getBackendAuthToken(), null)
  finishRefresh({ user: { role: 'STUDENT' }, accessToken: 'obsolete-token' })
  await rejectedRefresh
  assert.equal(await api.getBackendAuthToken(), null)
})

test('wrong current password is not refreshed or replayed and keeps the current session', async () => {
  reply = (config) => {
    throw Object.assign(new Error('Current password is incorrect.'), {
      config, response: { status: 401, data: { error: { code: 'AUTH_INVALID' } } },
    })
  }
  await assert.rejects(api.changePassword({ currentPassword: 'wrong-test', password: 'replacement-test' }))
  assert.deepEqual(calls.map((call) => call.url), ['/auth/change-password'])
  assert.equal(await api.getBackendAuthToken(), 'test-access')
})

test('throttled requests show the retry delay instead of an authentication error', () => {
  assert.equal(api.userFriendlyErrorMessage({ response: {
    status: 429, headers: { 'retry-after': '37' }, data: { error: { code: 'RATE_LIMIT_EXCEEDED' } },
  } }), 'Too many attempts. Please try again in 37 seconds.')
})

test('student self-registration sends only username and password with no email or default bus', async () => {
  reply = () => ({ user: { userId: 'new-student', username: 'student_1', email: null, role: 'STUDENT' }, student: { name: 'student_1' }, accessToken: 'signup-token' })
  const session = await api.registerStudent({ username: 'student_1', password: 'chosen-password', email: 'ignored@example.edu', role: 'SUPER_ADMIN' })
  assert.equal(calls[0].url, '/auth/register')
  assert.deepEqual(JSON.parse(calls[0].data), {
    username: 'student_1', password: 'chosen-password',
  })
  assert.equal(session.token, 'signup-token')
  assert.equal(session.user.email, null)
  assert.equal(session.user.role, 'STUDENT')
})

test('student login uses a username while Admin login continues using email', async () => {
  reply = () => ({ user: { role: 'STUDENT' }, accessToken: 'student-token' })
  await api.loginStudent({ username: 'student_1', password: 'chosen-password' })
  assert.deepEqual(JSON.parse(calls[0].data), { username: 'student_1', password: 'chosen-password' })
  reply = () => ({ user: { role: 'SUPER_ADMIN' }, accessToken: 'admin-token' })
  await api.loginAdmin({ email: 'admin@example.edu', password: 'admin-password' })
  assert.deepEqual(JSON.parse(calls[1].data), { email: 'admin@example.edu', password: 'admin-password' })
})
