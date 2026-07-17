import assert from 'node:assert/strict'
import {
  existsSync,
  rmSync,
  writeFileSync,
} from 'node:fs'

import { chromium } from 'playwright'
import {
  createPinia,
  setActivePinia,
} from 'pinia'
import { createServer } from 'vite'

function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })

  return { promise, resolve }
}

function answer({
  status,
  ok = false,
  title = status,
} = {}) {
  return {
    ok,
    mode: 'lookup',
    type: 'vocabulary',
    intent: 'vocabulary',
    status,
    source: ok
      ? 'bundled_knowledge'
      : 'safe_fallback',
    title,
  }
}

async function testStoreLifecycle() {
  const viteServer = await createServer({
    logLevel: 'error',
    server: {
      middlewareMode: true,
    },
  })

  try {
    const {
      useAiTutorStore,
      __test__: storeTest,
    } = await viteServer.ssrLoadModule(
      '/src/stores/ai-tutor.store.js',
    )

    const { useAuthStore } = await viteServer.ssrLoadModule(
      '/src/stores/auth.store.js',
    )

    setActivePinia(createPinia())

    const authStore = useAuthStore()
    authStore.firebaseUser = {
      uid: 'loading-ui-user',
    }
    authStore.profile = {
      uid: 'loading-ui-user',
      role: 'user',
      status: 'active',
    }

    const aiStore = useAiTutorStore()
    storeTest.clearResultCache()
    storeTest.clearLifecycle(aiStore)

    const first = deferred()

    const firstRequest = aiStore.requestPanda(
      'mặt trời',
      {
        askPanda: async ({ onProgress, requestId }) => {
          onProgress({
            state: 'searching_official',
            kind: 'lookup',
            requestId,
          })

          await Promise.resolve()

          onProgress({
            state: 'calling_external_ai',
            kind: 'lookup',
            requestId,
          })

          await first.promise

          return answer({
            status: 'success',
            ok: true,
            title: 'Mặt trời',
          })
        },
      },
    )

    await Promise.resolve()
    await Promise.resolve()

    assert.equal(aiStore.isSending, true)
    assert.equal(aiStore.requestState, 'calling_external_ai')
    assert.equal(aiStore.requestKind, 'lookup')
    assert.ok(aiStore.activeRequestId)
    assert.ok(aiStore.activeDeadlineAt > Date.now())

    const second = deferred()

    const secondRequest = aiStore.requestPanda(
      'mặt trăng',
      {
        askPanda: async ({ onProgress, requestId }) => {
          onProgress({
            state: 'searching_local',
            kind: 'lookup',
            requestId,
          })

          await second.promise

          return answer({
            status: 'success',
            ok: true,
            title: 'Mặt trăng',
          })
        },
      },
    )

    assert.equal(aiStore.isSending, true)
    assert.equal(aiStore.requestState, 'searching_local')

    second.resolve()
    const secondResult = await secondRequest

    first.resolve()
    const staleFirstResult = await firstRequest

    assert.equal(staleFirstResult, null)
    assert.equal(secondResult.title, 'Mặt trăng')
    assert.equal(aiStore.result.title, 'Mặt trăng')
    assert.equal(aiStore.requestState, 'success')
    assert.equal(aiStore.isSending, false)

    for (const status of [
      'clarify',
      'pending_review',
      'rejected',
      'timeout',
      'rate_limited',
      'offline',
      'fallback',
    ]) {
      storeTest.clearResultCache()
      storeTest.clearLifecycle(aiStore)

      const result = await aiStore.requestPanda(
        `state ${status}`,
        {
          askPanda: async () => answer({
            status,
            ok: false,
          }),
        },
      )

      assert.equal(result.status, status)
      assert.equal(
        aiStore.requestState,
        status,
        `${status} must not collapse into generic fallback`,
      )
      assert.equal(aiStore.isSending, false)
    }
  } finally {
    await viteServer.close()
  }
}

const TEST_HOST = '127.0.0.1'
const TEST_PORT = 5178
const HARNESS_PATH = 'panda-loading-ui-harness.html'
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]

const harness = String.raw`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
</head>
<body>
  <div id="app"></div>
  <script type="module">
    import '/src/styles/tokens.css'
    import '/src/styles/base.css'
    import PandaLookupPanel from '/src/components/ai/panda/PandaLookupPanel.vue'
    import { createApp, h, ref } from 'vue'

    const App = {
      setup() {
        const query = ref('mặt trời')
        const isLoading = ref(true)
        const deadlineAt = ref(Date.now() + 4_000)
        const submitCount = ref(0)
        const cancelCount = ref(0)
        const exampleCount = ref(0)

        return () => h('main', { class: 'loading-ui-harness' }, [
          h(PandaLookupPanel, {
            modelValue: query.value,
            isLoading: isLoading.value,
            deadlineAt: deadlineAt.value,
            requestState: 'calling_external_ai',
            requestKind: 'lookup',
            'onUpdate:modelValue': (value) => { query.value = value },
            onSubmit: () => { submitCount.value += 1 },
            onCancel: () => {
              cancelCount.value += 1
              isLoading.value = false
              deadlineAt.value = 0
            },
            onExample: (value) => {
              exampleCount.value += 1
              query.value = value
            },
          }),
          h('output', { id: 'loading-events' }, JSON.stringify({
            query: query.value,
            submitCount: submitCount.value,
            cancelCount: cancelCount.value,
            exampleCount: exampleCount.value,
          })),
        ])
      },
    }

    createApp(App).mount('#app')
  </script>
</body>
</html>`

function trimUrl(url) {
  return url.endsWith('/')
    ? url.slice(0, -1)
    : url
}

async function testLookupPanelInBrowser() {
  let server
  let browser

  try {
    writeFileSync(HARNESS_PATH, harness)

    server = await createServer({
      root: process.cwd(),
      logLevel: 'error',
      server: {
        host: TEST_HOST,
        port: TEST_PORT,
        strictPort: true,
      },
    })

    await server.listen()

    const resolvedUrl = server.resolvedUrls?.local?.find(
      (value) => value.includes(`${TEST_HOST}:${TEST_PORT}`),
    ) || `http://${TEST_HOST}:${TEST_PORT}/`

    const baseUrl = trimUrl(resolvedUrl)
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || null
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? {
        executablePath,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--no-proxy-server',
        ],
      } : {}),
    })

    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({ viewport })
      const page = await context.newPage()
      const browserErrors = []

      page.on('console', (message) => {
        if (message.type() === 'error') {
          browserErrors.push(message.text())
        }
      })

      page.on('pageerror', (error) => {
        browserErrors.push(error.message || String(error))
      })

      await page.goto(
        `${baseUrl}/${HARNESS_PATH}`,
        { waitUntil: 'networkidle' },
      )

      const input = page.getByLabel(
        'Nhập từ, cụm từ hoặc câu tiếng Trung / tiếng Việt',
      )
      const submit = page.getByRole('button', { name: 'Tra cứu' })
      const cancel = page.getByRole('button', {
        name: 'Dừng yêu cầu hiện tại',
      })

      assert.equal(await input.isDisabled(), false)
      assert.equal(await submit.isDisabled(), false)
      assert.equal(await cancel.isVisible(), true)
      assert.match(
        await page.locator('#panda-lookup-progress').innerText(),
        /Đang nhờ AI bổ sung/u,
      )

      const countdown = page.getByTestId('panda-countdown')
      const firstCountdown = Number.parseInt(
        (await countdown.innerText()).match(/(\d+)/u)?.[1] || '0',
        10,
      )
      assert.ok(firstCountdown > 0)

      await page.waitForTimeout(1_100)
      const nextCountdown = Number.parseInt(
        (await countdown.innerText()).match(/(\d+)/u)?.[1] || '0',
        10,
      )
      assert.ok(
        nextCountdown < firstCountdown,
        'countdown decreases from the real deadline',
      )

      await input.fill('mặt trăng')
      await submit.click()

      let events = JSON.parse(
        await page.locator('#loading-events').innerText(),
      )
      assert.equal(events.query, 'mặt trăng')
      assert.equal(events.submitCount, 1)

      await page.getByRole('button', { name: 'trà', exact: true }).click()
      events = JSON.parse(
        await page.locator('#loading-events').innerText(),
      )
      assert.equal(events.query, 'trà')
      assert.equal(events.exampleCount, 1)

      await cancel.click()
      assert.equal(await page.getByTestId('panda-countdown').count(), 0)
      events = JSON.parse(
        await page.locator('#loading-events').innerText(),
      )
      assert.equal(events.cancelCount, 1)

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth > 1,
      )

      assert.equal(
        overflow,
        false,
        `${viewport.width}: loading UI must not overflow`,
      )
      assert.deepEqual(
        browserErrors,
        [],
        `${viewport.width}: no browser errors`,
      )

      await context.close()
    }
  } finally {
    if (browser) await browser.close()
    if (server) await server.close()
    if (existsSync(HARNESS_PATH)) rmSync(HARNESS_PATH)
  }
}

await testStoreLifecycle()
await testLookupPanelInBrowser()

console.log('PASS test:panda-loading-ui')
