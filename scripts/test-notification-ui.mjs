import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

import { chromium } from 'playwright'
import { createServer } from 'vite'

import { formatUnreadNotificationCount, resolveUnreadCountAfterRead } from '../src/stores/notification-count-utils.js'

const TEST_HOST = '127.0.0.1'
const TEST_PORT = 5176
const HARNESS_PATH = 'notification-ui-harness.html'

assert.equal(formatUnreadNotificationCount(0), '')
assert.equal(formatUnreadNotificationCount(8), '8')
assert.equal(formatUnreadNotificationCount(99), '99')
assert.equal(formatUnreadNotificationCount(100), '99+')
assert.equal(resolveUnreadCountAfterRead(50, true), 49, '50 unread, loaded page marks 1 read => 49')
assert.equal(resolveUnreadCountAfterRead(50, false), 50, 'read notification does not change unread total')

const storeSource = readFileSync('src/stores/notification.store.js', 'utf8')
const popoverSource = readFileSync('src/components/notifications/NotificationPopover.vue', 'utf8')
const serviceSource = readFileSync('src/services/firestore/notification-service.js', 'utf8')
assert.match(storeSource, /loadError:/u)
assert.match(storeSource, /mutationError:/u)
assert.match(storeSource, /return \{ ok: false, error: this\.mutationError \}/u)
assert.match(popoverSource, /mutationError/u)
assert.match(popoverSource, /v-if="notifications\.length > 0"/u)
assert.match(serviceSource, /writeBatch/u)
assert.match(serviceSource, /getDoc\(getNotificationRef\(notificationId\)\)/u)
assert.match(serviceSource, /subscribeToMyNotifications/u)
assert.match(serviceSource, /onSnapshot/u)
assert.match(storeSource, /startRealtimeSubscription/u)
assert.match(storeSource, /async syncNow/u)

const harness = String.raw`<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Notification UI Harness</title>
  </head>
  <body>
    <button id="outside-target" type="button">Outside</button>
    <div id="app"></div>
    <script type="module">
      import '/src/styles/tokens.css'
      import '/src/styles/base.css'
      import '/src/styles/layout.css'
      import '/src/styles/components.css'

      import { createApp, h, nextTick } from 'vue'
      import { createPinia } from 'pinia'
      import { createRouter, createMemoryHistory } from 'vue-router'
      import NotificationBell from '/src/components/notifications/NotificationBell.vue'
      import { useNotificationStore } from '/src/stores/notification.store.js'

      const EmptyRoute = { render: () => null }
      const App = {
        setup() {
          const store = useNotificationStore()
          window.__notificationTest = {
            async setCount(value) {
              store.unreadCount = value
              await nextTick()
            },
            async seedRows(count = 30) {
              store.notifications = Array.from({ length: count }, (_, index) => ({
                id: 'n-' + index,
                title: 'Thông báo ' + index,
                message: 'Nội dung ' + index,
                isRead: false,
                createdAt: new Date().toISOString(),
                roleScope: 'user',
              }))
              store.unreadCount = 50
              await nextTick()
            },
            async setMutationError(value) {
              store.mutationError = value
              await nextTick()
            },
            async setLoadError(value) {
              store.loadError = value
              await nextTick()
            },
          }
          return () => h('div', { style: 'display:flex;justify-content:flex-end;padding:16px' }, [h(NotificationBell, { roleScope: 'user' })])
        },
      }

      const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: EmptyRoute }] })
      const app = createApp(App)
      app.use(createPinia())
      app.use(router)
      await router.push('/')
      await router.isReady()
      app.mount('#app')
    </script>
  </body>
</html>`

function trimTrailingSlash(url) {
  return url.endsWith('/') ? url.slice(0, -1) : url
}

async function startViteServer() {
  try {
    const server = await createServer({
      root: process.cwd(),
      logLevel: 'error',
      server: { host: TEST_HOST, port: TEST_PORT, strictPort: true },
    })
    await server.listen()
    const resolved = server.resolvedUrls?.local?.find((url) => url.includes(`${TEST_HOST}:${TEST_PORT}`))
    const baseUrl = trimTrailingSlash(resolved || `http://${TEST_HOST}:${TEST_PORT}/`)
    console.log(`Vite notification test server listening: ${baseUrl}`)
    return { server, baseUrl }
  } catch (error) {
    if (error?.code === 'EADDRINUSE' || /EADDRINUSE|already in use/i.test(error?.message || '')) {
      throw new Error(`Port ${TEST_HOST}:${TEST_PORT} is already in use. Stop that process and rerun npm.cmd run test:notification-ui.`)
    }
    throw error
  }
}

async function setCount(page, value) {
  await page.evaluate((count) => window.__notificationTest.setCount(count), value)
}

async function assertBadge(page, count, expectedText) {
  await setCount(page, count)
  const badge = page.locator('.notification-bell__badge')
  if (!expectedText) {
    assert.equal(await badge.count(), 0, `${count}: badge hidden`)
    return
  }
  await badge.waitFor({ state: 'visible' })
  assert.equal((await badge.innerText()).trim(), expectedText, `${count}: badge label`)
  const aria = await page.locator('.notification-bell__trigger').getAttribute('aria-label')
  assert.match(aria, /thông báo chưa đọc|không có thông báo chưa đọc/i, `${count}: aria label includes count context`)
}

async function runBrowserAssertions(baseUrl) {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  const consoleErrors = []
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })

  try {
    await page.goto(`${baseUrl}/${HARNESS_PATH}`, { waitUntil: 'networkidle' })
    assert.ok((await page.locator('#app').innerHTML()).trim(), '#app not empty')

    await assertBadge(page, 0, '')
    await assertBadge(page, 8, '8')
    await assertBadge(page, 99, '99')
    await assertBadge(page, 100, '99+')

    const trigger = page.locator('.notification-bell__trigger')
    await trigger.focus()
    await page.keyboard.press('Space')
    await page.waitForSelector('.notification-popover')
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
    const popover = page.locator('.notification-popover')
    const box = await popover.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= 390, 'mobile popover is not cut horizontally')
    assert.equal(
      await popover.evaluate((element) => element.parentElement?.classList.contains('notification-bell__portal')),
      true,
      'popover is teleported outside the sticky topbar stacking context',
    )
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'popover does not create a horizontal layout strip',
    )
    await page.keyboard.press('Escape')
    await page.waitForSelector('.notification-popover', { state: 'detached' })
    assert.equal(await trigger.evaluate((element) => document.activeElement === element), true, 'Escape restores trigger focus')

    await trigger.click()
    await page.waitForSelector('.notification-popover')

    // FIX REGRESSION: a failed mark-read/delete keeps existing rows visible.
    await page.evaluate(async () => {
      await window.__notificationTest.seedRows(3)
      await window.__notificationTest.setMutationError(
        'Chưa đánh dấu được thông báo. Vui lòng thử lại.',
      )
    })
    assert.equal(await page.locator('.notification-item').count(), 3)
    assert.match(
      await page.locator('.notification-popover__alert').first().innerText(),
      /Chưa đánh dấu được thông báo/u,
    )

    await page.evaluate(async () => {
      await window.__notificationTest.setMutationError('')
      await window.__notificationTest.setLoadError('Không tải được thông báo. Vui lòng thử lại.')
    })
    assert.equal(await page.locator('.notification-item').count(), 3, 'refresh error preserves loaded rows')

    await page.locator('#outside-target').click()
    await page.waitForSelector('.notification-popover', { state: 'detached' })

    assert.deepEqual(consoleErrors, [], 'no severe console errors')
  } finally {
    await context.close()
    await browser.close()
  }
}

let server
try {
  writeFileSync(HARNESS_PATH, harness)
  const started = await startViteServer()
  server = started.server
  const response = await fetch(`${started.baseUrl}/${HARNESS_PATH}`)
  assert.equal(response.ok, true, 'notification harness served')
  await runBrowserAssertions(started.baseUrl)
  console.log('PASS test:notification-ui')
} finally {
  if (server) await server.close()
  if (existsSync(HARNESS_PATH)) rmSync(HARNESS_PATH)
}