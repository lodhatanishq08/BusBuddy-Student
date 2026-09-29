import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
let requests = []
let sockets = 0
let role = 'STUDENT'
let rejectRefresh = false
let restoreUnavailable = false
let restoreMissing = false
let expirePreferenceRequest = true
let accessToken = 'browser-test-token'
const session = () => ({
  user: { userId: 'test_student', role, email: 'test@example.edu', mustChangePassword: false },
  student: { userId: 'test_student', name: 'Test Student', busId: 'bus_14', customPin: null },
  accessToken,
})
await page.route('**/api/v1/**', async (route) => {
  const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
  requests.push(path)
  if (path === '/auth/session' && restoreUnavailable) return route.fulfill({ status: 503, json: { error: { code: 'SERVER_ERROR' } } })
  if (path === '/auth/session' && restoreMissing) return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  if (path === '/auth/session' && rejectRefresh) return route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } })
  if (path === '/auth/refresh' && rejectRefresh) return route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } })
  if (path === '/auth/refresh') accessToken = 'refreshed-browser-token'
  if (path === '/students/me/preferences' && expirePreferenceRequest) {
    expirePreferenceRequest = false
    return route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } })
  }
  let data = {}
  if (path === '/auth/login' || path === '/auth/refresh' || path === '/auth/session') data = session()
  if (path === '/students/me/preferences') data = { ...session().student, ...route.request().postDataJSON() }
  if (path === '/buses') data = [{ busId: 'bus_14', displayName: 'Bus 14', active: true }, { busId: 'bus_15', displayName: 'Bus 15', active: true }]
  if (/^\/buses\/bus_\d+$/.test(path)) data = { busId: path.split('/').at(-1), routeId: null }
  if (path.endsWith('/live-state')) data = { busId: path.split('/')[2], tripState: 'WAITING_FOR_SHIFT', locationState: 'HIDDEN', withinShiftWindow: false, location: null }
  if (path === '/students/me/notifications') data = []
  if (path === '/admin/dashboard') data = { buses: [{ busId: 'bus_14', displayNumber: '14' }], drivers: [], assignments: [], schedules: [], presets: [], trips: [], locations: [] }
  if (path.startsWith('/admin/users') || path === '/admin/student-whitelist') data = []
  await route.fulfill({ json: { data } })
})
await page.routeWebSocket('ws://127.0.0.1:39999/ws', (ws) => {
  sockets++
  ws.onMessage((raw) => {
    const message = JSON.parse(raw)
    if (message.type === 'client_hello') {
      ws.send(JSON.stringify({ version: 1, type: 'ack', payload: { role: 'STUDENT' } }))
      ws.send(JSON.stringify({ version: 1, type: 'bus_live_state', payload: { busId: message.payload.busId, tripState: 'WAITING_FOR_SHIFT', locationState: 'HIDDEN', withinShiftWindow: false, location: null } }))
    }
    if (message.type === 'ping') ws.send(JSON.stringify({ version: 1, type: 'pong', payload: {} }))
  })
})
try {
  await page.clock.install()
  await page.goto('http://127.0.0.1:5178')
  await page.getByRole('button', { name: 'Continue', exact: true }).waitFor()
  await page.clock.runFor(65000)
  assert.equal(requests.length, 0, 'Login screen must make zero backend requests')
  assert.equal(sockets, 0)

  await page.locator('input[name=email]').fill('test@example.edu')
  await page.locator('input[name=password]').fill('test-password')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('heading', { name: 'Test Student' }).waitFor()
  await page.getByRole('combobox', { name: 'Select bus to track' }).selectOption('15')
  await page.waitForFunction(() => document.querySelector('.bus-switcher strong')?.textContent === 'Bus 15')
  await page.clock.runFor(65000)
  assert.ok(!requests.some((path) => path.includes('bus_9')), 'There must be no default Bus 9 requests')
  assert.ok(requests.filter((path) => path.endsWith('/live-state')).length <= 3, 'GPS tracking must not produce a REST storm')

  await page.getByRole('button', { name: 'Set primary', exact: true }).click()
  await page.getByRole('button', { name: 'Primary', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('busbuddy.session')).token), 'refreshed-browser-token', 'Saving preferences must not restore the pre-refresh token')

  await page.reload()
  await page.getByRole('heading', { name: 'Test Student' }).waitFor()
  await page.waitForLoadState('networkidle')
  restoreUnavailable = true
  requests = []
  await page.reload()
  await page.getByRole('button', { name: 'Try again', exact: true }).waitFor()
  assert.ok(await page.evaluate(() => localStorage.getItem('busbuddy.session')), 'Network failures must retain the saved login')
  assert.ok(requests.every((path) => path === '/auth/session'), 'Unvalidated saved sessions must not start tracking')
  restoreUnavailable = false
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await page.getByRole('heading', { name: 'Test Student' }).waitFor()
  restoreMissing = true
  requests = []
  await page.reload()
  await page.getByText("BusBuddy's sign-in service is unavailable.", { exact: false }).waitFor()
  const beforeRetry = requests.filter((path) => path === '/auth/session').length
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await page.getByText('Still unable to reconnect.', { exact: false }).waitFor()
  assert.equal(requests.filter((path) => path === '/auth/session').length, beforeRetry + 1, 'Retry must request session again after a 404')
  restoreMissing = false
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await page.getByRole('heading', { name: 'Test Student' }).waitFor()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await page.screenshot({ path: `../Docs/student-${width}-verification.png`, fullPage: true })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Student overflow at ${width}px: ${await page.evaluate(() => [...document.querySelectorAll('body *')].filter((node) => node.getBoundingClientRect().right > innerWidth).map((node) => node.className).slice(0, 15).join(', '))}`)
  }
  await page.getByRole('button', { name: 'Log out', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).waitFor()
  await page.waitForTimeout(150)
  const afterLogout = requests.length
  await page.clock.runFor(65000)
  assert.equal(requests.length, afterLogout, 'Logout must stop tracking and notification requests')

  await page.evaluate(() => localStorage.setItem('busbuddy.session', JSON.stringify({ token: 'expired', user: { role: 'STUDENT' }, student: { name: 'Old user', busId: 'bus_9' } })))
  rejectRefresh = true
  requests = []
  await page.reload()
  await page.getByRole('button', { name: 'Continue', exact: true }).waitFor()
  assert.ok(requests.every((path) => ['/auth/session', '/auth/refresh'].includes(path)), 'Rejected saved sessions must not start bus requests')
  assert.equal(await page.evaluate(() => localStorage.getItem('busbuddy.session')), null)

  await page.getByRole('button', { name: 'Login as Admin' }).click()
  await page.getByRole('button', { name: 'Continue to Admin' }).waitFor()
  assert.equal(await page.locator('.admin-shell').count(), 0)
  rejectRefresh = false; role = 'SUPER_ADMIN'
  await page.locator('input[name=email]').fill('admin@example.edu')
  await page.locator('input[name=password]').fill('test-password')
  await page.getByRole('button', { name: 'Continue to Admin' }).click()
  await page.getByRole('heading', { name: 'Schedule Time' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Schedule Time' }).waitFor()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Admin overflow at ${width}px`)
    await page.screenshot({ path: `../Docs/admin-${width}-verification.png`, fullPage: true })
  }
  assert.deepEqual(errors, [])
  console.log('Browser checks passed: anonymous idle, dynamic fleet, bounded requests, preference save across token refresh, reload, logout, expired-session rejection, admin login/protection; no page errors.')
} finally { await browser.close() }
