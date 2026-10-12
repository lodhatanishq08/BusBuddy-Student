import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const buses = Array.from({ length: 12 }, (_, index) => ({ busId: `bus_${index + 9}`, displayNumber: String(index + 9) }))
const drivers = buses.map((_, index) => ({ driverId: `driver_${index + 1}`, displayName: `Driver ${index + 1}` }))
const matches = buses.map((bus, index) => ({ busId: bus.busId, driverId: drivers[index].driverId }))
const dashboard = {
  buses, drivers, assignments: matches.map((match) => ({ ...match, active: true, shift: 'MORNING' })),
  schedules: ['MORNING', 'EVENING'].flatMap((shift) => buses.map((bus) => ({
    busId: bus.busId, shift, startTime: shift === 'MORNING' ? '07:30' : '16:00',
    endTime: shift === 'MORNING' ? '09:30' : '18:00', active: true,
  }))),
  presets: [
    { presetId: 'preset_1', name: 'Morning route 1', shift: 'MORNING', active: true, matches },
    { presetId: 'preset_2', name: 'Morning route 2', shift: 'MORNING', active: false, matches },
  ],
  trips: [], locations: [],
}
const session = { user: { userId: 'admin_test', role: 'SUPER_ADMIN', email: 'admin@example.edu' }, accessToken: 'test-only-token' }
const mutations = []
let failNextMutation = false
let failNextDashboard = false
let releaseMutation
let mutationGate

await page.route('**/api/v1/**', async (route) => {
  const request = route.request()
  const path = new URL(request.url()).pathname.replace('/api/v1', '')
  const mutation = ['POST', 'PATCH', 'DELETE'].includes(request.method()) && path.startsWith('/admin/')
  if (mutation) {
    mutations.push({ path, body: request.postDataJSON() })
    if (mutationGate) await mutationGate
    if (failNextMutation) {
      failNextMutation = false
      return route.fulfill({ status: 503, json: { error: { code: 'SERVER_ERROR', message: 'Service unavailable' } } })
    }
  }
  let data = {}
  if (path.startsWith('/auth/')) data = session
  if (path === '/admin/dashboard') {
    if (failNextDashboard) {
      failNextDashboard = false
      return route.fulfill({ status: 503, json: { error: { code: 'SERVER_ERROR' } } })
    }
    data = dashboard
  }
  if (path.startsWith('/admin/users') || path === '/admin/student-whitelist') data = []
  if (path === '/admin/schedules') {
    const body = request.postDataJSON()
    for (const window of body.schedules) {
      Object.assign(dashboard.schedules.find((entry) => entry.shift === body.shift && entry.busId === window.busId), window,
        { active: Boolean(window.startTime && window.endTime) })
    }
    data = dashboard.schedules.filter((entry) => entry.shift === body.shift)
  }
  if (path.endsWith('/activate')) {
    const id = path.split('/').at(-2)
    dashboard.presets.forEach((preset) => { preset.active = preset.presetId === id })
    data = dashboard.presets.find((preset) => preset.active)
  }
  await route.fulfill({ json: { data } })
})

async function assertFeedbackVisible() {
  const bounds = await page.locator('.admin-feedback').boundingBox()
  const nav = await page.locator('.admin-bottom-nav').boundingBox()
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height < nav.y, 'Feedback must remain visible above navigation')
}

try {
  await page.goto(`${process.env.ADMIN_TEST_URL || 'http://127.0.0.1:5186'}/admin`)
  await page.locator('input[name=email]').fill('admin@example.edu')
  await page.locator('input[name=password]').fill('test-password')
  await page.getByRole('button', { name: 'Continue to Admin' }).click()
  await page.getByRole('heading', { name: 'Schedule Time' }).waitFor()
  const card = (index) => page.locator('.admin-window-card').nth(index)
  await card(0).getByLabel('Start', { exact: true }).fill('08:00')
  await card(11).getByRole('button', { name: 'Reset time for BUS 20' }).click()
  await page.getByRole('status').filter({ hasText: 'times cleared' }).waitFor()
  await assertFeedbackVisible()
  assert.deepEqual(mutations.at(-1).body, { shift: 'MORNING', schedules: [{ busId: 'bus_20', startTime: null, endTime: null }] })
  assert.equal(await card(11).getByLabel('Start', { exact: true }).inputValue(), '')
  assert.equal(await card(11).getByLabel('End', { exact: true }).inputValue(), '')
  assert.equal(await card(0).getByLabel('Start', { exact: true }).inputValue(), '08:00', 'Reset must preserve other unsaved edits')
  await page.getByRole('tab', { name: 'Evening Going home' }).click()
  assert.equal(await card(11).getByLabel('Start', { exact: true }).inputValue(), '16:00', 'Morning reset must not change evening times')
  await page.reload()
  await page.getByRole('heading', { name: 'Schedule Time' }).waitFor()
  assert.equal(await card(11).getByLabel('Start', { exact: true }).inputValue(), '', 'Reset must survive reload')

  await page.getByRole('button', { name: 'Assign', exact: true }).click()
  assert.equal(await page.locator('.admin-preset-card').count(), 2, 'Each preset must appear exactly once')
  await page.getByRole('button', { name: 'Set active', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'Preset activated' }).waitFor()
  await assertFeedbackVisible()
  assert.equal(await page.locator('.active-preset .admin-preset-title').textContent(), 'Morning route 2')
  assert.equal(await page.locator('.admin-preset-card').count(), 2, 'Activation must not create a duplicate summary')
  const reapplied = page.waitForResponse((response) => response.url().endsWith('/admin/assignment-presets/preset_2/activate') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Reapply assignments', exact: true }).click()
  await reapplied
  await page.getByRole('status').filter({ hasText: 'Preset activated' }).waitFor()
  assert.equal(await page.locator('.active-preset .admin-preset-title').textContent(), 'Morning route 2', 'Reapply must keep the selected preset active')
  assert.equal(await page.locator('.admin-preset-card').count(), 2, 'Reapply must not create another preset')

  await page.getByRole('button', { name: 'Switch to Hindi' }).click()
  await page.getByRole('heading', { name: 'सहेजी गई आवंटन योजनाएँ' }).waitFor()
  await page.getByRole('button', { name: 'सक्रिय करें', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'योजना सक्रिय कर दी गई है' }).waitFor()
  await assertFeedbackVisible()
  assert.equal(await page.locator('.active-preset .admin-preset-title').textContent(), 'Morning route 1')
  await page.getByRole('button', { name: 'योजना बदलें: Morning route 2', exact: true }).click()
  await page.getByRole('heading', { name: 'सुबह के चालक आवंटन बदलें' }).waitFor()
  await page.getByRole('button', { name: 'रद्द करें', exact: true }).click()
  await page.getByRole('button', { name: 'समय-सारणी', exact: true }).click()
  await page.getByRole('heading', { name: 'निर्धारित समय' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'सुबह की समय-सारणी सहेजें' }).count(), 1)

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Schedule overflow at ${width}px`)
    await page.getByRole('button', { name: 'बस आवंटन', exact: true }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Preset overflow at ${width}px`)
    if (process.env.ADMIN_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.ADMIN_SCREENSHOT_DIR}/admin-presets-${width}.png`, fullPage: true })
    await page.getByRole('button', { name: 'समय-सारणी', exact: true }).click()
    if (process.env.ADMIN_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.ADMIN_SCREENSHOT_DIR}/admin-schedule-${width}.png`, fullPage: true })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Switch to English' }).click()
  failNextMutation = true
  await page.getByRole('button', { name: 'Save Morning Schedule' }).click()
  await page.getByRole('alert').waitFor()
  await assertFeedbackVisible()
  assert.equal(await page.locator('.admin-window-card').count(), 12, 'Action failures must keep the form available')

  mutationGate = new Promise((resolve) => { releaseMutation = resolve })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.getByRole('button', { name: 'Save Morning Schedule' }).click()
  await page.getByRole('status').filter({ hasText: 'Saving changes' }).waitFor()
  await assertFeedbackVisible()
  assert.ok(await page.getByRole('button', { name: 'Save Morning Schedule' }).isDisabled())
  releaseMutation()
  mutationGate = null
  await page.getByRole('status').filter({ hasText: 'Morning schedule saved' }).waitFor()
  await page.getByRole('button', { name: 'Dismiss message' }).click()
  assert.equal(await page.locator('.admin-feedback').count(), 0)
  failNextDashboard = true
  await page.getByRole('button', { name: 'Save Morning Schedule' }).click()
  await page.getByRole('alert').filter({ hasText: 'Changes were saved' }).waitFor()
  assert.equal(await page.locator('.admin-window-card').count(), 12)
  await assertFeedbackVisible()
  assert.deepEqual(errors, [])
  console.log('Admin browser checks passed: persisted shift-only reset, draft preservation, single active preset, Hindi labels and feedback, visible pending/success/error messages, retry, 320/390/768/1440px layouts; no page errors.')
} finally {
  releaseMutation?.()
  await browser.close()
}
