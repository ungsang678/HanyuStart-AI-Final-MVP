import assert from 'node:assert/strict'
import { existsSync, rmSync, writeFileSync } from 'node:fs'

import { chromium } from 'playwright'
import { createServer } from 'vite'

const TEST_HOST = '127.0.0.1'
const TEST_PORT = 5176
const HARNESS_PATH = 'panda-loading-ui-harness.html'
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]

const harness = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><div id="app"></div>
<script type="module">
  import '/src/styles/tokens.css'
  import '/src/styles/base.css'
  import PandaLookupPanel from '/src/components/ai/panda/PandaLookupPanel.vue'
  import { createApp, h, ref } from 'vue'

  const App = {
    setup() {
      const query = ref('mặt trời')
      const isLoading = ref(false)
      const requestState = ref('idle')
      const requestKind = ref('lookup')
      const submitted = ref(0)

      const submit = () => {
        if (isLoading.value) return
        submitted.value += 1
        isLoading.value = true
        requestState.value = requestKind.value === 'translation' ? 'searching_local' : 'calling_external_ai'
        window.setTimeout(() => {
          requestState.value = 'success'
          isLoading.value = false
        }, 450)
      }

      return () => h('main', { class: 'panda-loading-harness' }, [
        h('button', { id: 'set-translation', type: 'button', onClick: () => { requestKind.value = 'translation' } }, 'translation'),
        h('output', { id: 'submit-count' }, String(submitted.value)),
        h(PandaLookupPanel, {
          modelValue: query.value,
          isLoading: isLoading.value,
          requestState: requestState.value,
          requestKind: requestKind.value,
          'onUpdate:modelValue': (value) => { query.value = value },
          onSubmit: submit,
        }),
      ])
    },
  }
  createApp(App).mount('#app')
</script></body></html>`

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
    console.log(`Vite loading test server listening: ${baseUrl}`)
    return { server, baseUrl }
  } catch (error) {
    if (error?.code === 'EADDRINUSE' || /EADDRINUSE|already in use/i.test(error?.message || '')) {
      throw new Error(`Port ${TEST_HOST}:${TEST_PORT} is already in use. Stop that process and rerun npm.cmd run test:panda-loading-ui.\n${error.message}`)
    }
    throw error
  }
}

async function assertViewport(browser, baseUrl, viewport) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const errors = []

  try {
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message || String(error)))

    await page.goto(`${baseUrl}/${HARNESS_PATH}`, { waitUntil: 'networkidle' })
    const input = page.locator('#panda-lookup-input')
    const submit = page.locator('.panda-lookup__field button[type="submit"]')

    await submit.click()
    await page.waitForSelector('#panda-lookup-progress')

    assert.equal(await input.isDisabled(), true, `${viewport.width}: input disabled while request is active`)
    assert.equal(await input.getAttribute('aria-busy'), 'true', `${viewport.width}: input exposes aria-busy`)
    assert.equal(await submit.isDisabled(), true, `${viewport.width}: submit disabled while request is active`)
    assert.match(await submit.innerText(), /Đang tra/, `${viewport.width}: lookup button label`)
    assert.match(await page.locator('#panda-lookup-progress').innerText(), /Đang nhờ AI bổ sung/, `${viewport.width}: external progress label`)

    await page.locator('.panda-lookup__form').press('Enter')
    assert.equal(await page.locator('#submit-count').innerText(), '1', `${viewport.width}: duplicate Enter prevented`)

    await page.waitForSelector('#panda-lookup-progress', { state: 'detached' })
    assert.equal(await input.isDisabled(), false, `${viewport.width}: input re-enabled after completion`)
    assert.equal(await input.getAttribute('aria-busy'), 'false', `${viewport.width}: busy state clears`)

    await page.locator('#set-translation').click()
    await submit.click()
    await page.waitForSelector('#panda-lookup-progress')
    assert.match(await page.locator('#panda-lookup-progress').innerText(), /Đang dịch câu/, `${viewport.width}: translation label`)
    await page.waitForSelector('#panda-lookup-progress', { state: 'detached' })

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth > 1)
    assert.equal(overflow, false, `${viewport.width}: no horizontal overflow`)
    assert.deepEqual(errors, [], `${viewport.width}: no console errors`)
    console.log(`PASS loading viewport ${viewport.width}x${viewport.height}`)
  } finally {
    await context.close()
  }
}

let server
let browser
try {
  writeFileSync(HARNESS_PATH, harness)
  const started = await startViteServer()
  server = started.server
  browser = await chromium.launch({ headless: true })
  for (const viewport of VIEWPORTS) await assertViewport(browser, started.baseUrl, viewport)
  console.log('PASS test:panda-loading-ui')
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
  if (existsSync(HARNESS_PATH)) rmSync(HARNESS_PATH)
}
