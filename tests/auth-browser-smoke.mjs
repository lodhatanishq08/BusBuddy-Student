import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir } from 'node:fs/promises'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
const page = await context.newPage()
const errors = []
const calls = []
page.on('pageerror', (error) => errors.push(error.message))
// Test fixtures only: API persistence/security is covered by the backend suite.
const student = { user: { userId: 'student_test', username: 'student-test', email: null, role: 'STUDENT' }, student: { userId: 'student_test', name: 'student-test', busId: null, customPin: null }, accessToken: 'student-test-token' }
const admin = { user: { userId: 'admin_test', email: 'admin@example.edu', role: 'SUPER_ADMIN' }, accessToken: 'admin-test-token' }
let activeSession = null
await page.route('**/api/v1/**', async (route) => {
  const request = route.request()
  const path = new URL(request.url()).pathname.replace('/api/v1', '')
  const body = request.postData() ? request.postDataJSON() : null
  calls.push({ path, body })
  let data = {}
  if (path === '/auth/register') {
    assert.deepEqual(Object.keys(body).sort(), ['password', 'username'])
    if (body.username === 'taken') return route.fulfill({ status: 409, json: { error: { code: 'USERNAME_ALREADY_REGISTERED', message: 'This username is taken. Choose another one.' } } })
    activeSession = student
    data = student
  } else if (path === '/auth/login') {
    if (body.password === 'wrong-password') return route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } })
    activeSession = body.email === admin.user.email ? admin : student
    data = activeSession
  } else if (path === '/auth/session' || path === '/auth/refresh') {
    if (!activeSession) return route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } })
    data = activeSession
  } else if (path === '/auth/logout') {
    activeSession = null
    return route.fulfill({ status: 204 })
  } else if (path === '/buses' || path === '/students/me/notifications') data = []
  else if (path === '/admin/dashboard') data = { buses: [], drivers: [], schedules: [], presets: [], trips: [] }
  else if (path.startsWith('/admin/users')) data = [admin.user, student.user]
  await route.fulfill({ json: { data } })
})

try {
  const url = process.env.AUTH_TEST_URL || 'http://127.0.0.1:5186'
  await page.goto(url)
  await page.getByRole('tab', { name: 'Create account', exact: true }).click()
  assert.equal(await page.locator('input[type=email]').count(), 0)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Signup overflow at ${width}px`)
    await page.locator('input[name=username]').fill('student-test')
    assert.ok(await page.locator('input[name=username]').evaluate((input) => input.checkValidity()), 'Hyphenated username must be valid in the browser')
    if (process.env.AUTH_SCREENSHOT_DIR) {
      await mkdir(process.env.AUTH_SCREENSHOT_DIR, { recursive: true })
      await page.screenshot({ path: `${process.env.AUTH_SCREENSHOT_DIR}/student-signup-${width}.png`, fullPage: true })
    }
  }
  assert.equal(calls.filter((call) => !call.path.startsWith('/auth/')).length, 0, 'No tracking before signup')
  await page.locator('input[name=password]').fill('chosen-password')
  await page.locator('input[name=confirmPassword]').fill('different-password')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Passwords do not match' }).waitFor()
  assert.equal(calls.filter((call) => call.path === '/auth/register').length, 0)
  await page.getByRole('button', { name: 'Show password', exact: true }).click()
  assert.equal(await page.locator('input[name=password]').getAttribute('type'), 'text')
  await page.locator('input[name=confirmPassword]').fill('chosen-password')
  await page.locator('input[name=username]').fill('taken')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'This username is taken' }).waitFor()
  await page.locator('input[name=username]').fill('student-test')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByRole('heading', { name: 'student-test', exact: true }).waitFor()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('busbuddy.session')))
  assert.equal(saved.user.username, 'student-test')
  assert.ok(!JSON.stringify(saved).includes('chosen-password'), 'Never store the chosen password')
  await page.reload()
  await page.getByRole('heading', { name: 'student-test', exact: true }).waitFor()
  assert.ok(calls.some((call) => call.path === '/auth/session'))
  await page.getByRole('button', { name: 'Log out', exact: true }).click()
  await page.getByRole('tab', { name: 'Sign in', exact: true }).waitFor()
  await page.locator('input[name=username]').fill('student-test')
  await page.locator('input[name=password]').fill('wrong-password')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Sign-in details are incorrect' }).waitFor()
  await page.locator('input[name=password]').fill('chosen-password')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('heading', { name: 'student-test', exact: true }).waitFor()

  // A student session cannot open /admin or gain access through Admin login.
  await page.goto(`${url}/admin`)
  await page.locator('input[name=email]').waitFor()
  assert.equal(await page.getByRole('tab', { name: 'Create account', exact: true }).count(), 0)
  assert.equal(await page.locator('.admin-shell').count(), 0)
  await page.locator('input[name=email]').fill('student@example.edu')
  await page.locator('input[name=password]').fill('chosen-password')
  await page.getByRole('button', { name: 'Continue to Admin' }).click()
  await page.getByRole('alert').filter({ hasText: 'Admin access is required' }).waitFor()
  await page.locator('input[name=email]').fill(admin.user.email)
  await page.getByRole('button', { name: 'Continue to Admin' }).click()
  await page.getByRole('heading', { name: 'Schedule Time', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Users', exact: true }).click()
  await page.getByRole('heading', { name: 'User Management', exact: true }).waitFor()
  await page.getByText('student-test', { exact: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'New Student', exact: true }).count(), 0)
  assert.equal(await page.getByRole('heading', { name: 'Approved Student Emails' }).count(), 0)
  assert.equal(calls.filter((call) => call.path === '/admin/student-whitelist').length, 0)
  assert.equal(await page.getByRole('heading', { name: 'New Driver', exact: true }).count(), 1)
  await page.reload()
  await page.getByRole('heading', { name: 'Schedule Time', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Log out Admin' }).click()
  await page.locator('input[name=email]').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('busbuddy.admin.session')), null)
  assert.deepEqual(errors, [])
  console.log('Auth browser checks passed: signup, validation, duplicate username, password peek, login, reload, logout, Admin protection, username management and 320/390/768/1440px layouts.')
} catch (error) {
  console.error('Browser state:', { url: page.url(), text: await page.locator('body').innerText(), errors, paths: calls.slice(-20).map((call) => call.path) })
  throw error
} finally {
  await browser.close()
}
