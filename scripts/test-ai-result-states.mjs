import assert from 'node:assert/strict'
import {
  existsSync,
  rmSync,
  writeFileSync,
} from 'node:fs'

import { chromium } from 'playwright'
import { createServer } from 'vite'

const TEST_HOST = '127.0.0.1'
const TEST_PORT = 5177
const HARNESS_PATH = 'panda-result-states-harness.html'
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
    import PandaResultCard from '/src/components/ai/panda/PandaResultCard.vue'
    import PandaResultState from '/src/components/ai/panda/PandaResultState.vue'
    import { createApp, h, ref } from 'vue'

    const official = {
      ok: true,
      type: 'vocabulary',
      status: 'success',
      source: 'official_firestore',
      title: 'Từ vựng: 豆浆',
      validation: { status: 'not_applicable' },
      data: {
        vocabulary: {
          hanzi: '豆浆',
          pinyin: 'dòujiāng',
          meaningVi: 'sữa đậu nành',
          wordType: 'noun',
        },
      },
      examples: [{
        zh: '我每天早上喝一杯豆浆。',
        pinyin: 'Wǒ měitiān zǎoshang hē yì bēi dòujiāng.',
        vi: 'Tôi uống một cốc sữa đậu nành mỗi sáng.',
      }],
      tips: [],
    }

    const aiValid = {
      ok: true,
      type: 'vocabulary',
      status: 'pending_review',
      source: 'cloudflare_workers_ai',
      title: 'Từ vựng: 下雨',
      validation: { status: 'valid' },
      data: {
        vocabulary: {
          hanzi: '下雨',
          pinyin: 'xiàyǔ',
          meaningVi: 'trời mưa; có mưa',
          wordType: 'verb',
        },
      },
      examples: [{
        zh: '今天下午可能会下雨。',
        pinyin: 'Jīntiān xiàwǔ kěnéng huì xiàyǔ.',
        vi: 'Chiều nay có thể sẽ mưa.',
      }],
      tips: [],
    }

    const clarifyAnswer = {
      ok: false,
      type: 'vocabulary_clarification',
      status: 'clarify',
      source: 'none',
      clarificationRequired: true,
      clarification: {
        reason: 'no_tone_collision',
        options: [
          {
            id: 'strawberry',
            query: 'dâu tây',
            label: 'dâu tây',
            hanzi: '草莓',
            pinyin: 'cǎoméi',
          },
          {
            id: 'hand-pain',
            query: 'đau tay',
            label: 'đau tay',
            hanzi: '手疼',
            pinyin: 'shǒu téng',
          },
        ],
      },
    }

    const pendingUnsafe = {
      ok: false,
      status: 'pending_review',
      validation: { status: 'requires_review' },
    }

    const App = {
      setup() {
        const retry = ref(0)
        const search = ref(0)
        const check = ref(0)
        const selected = ref('')

        const state = (id, kind, answer = null) => h(
          'section',
          { id },
          [h(PandaResultState, {
            kind,
            answer,
            onRetry: () => { retry.value += 1 },
            onSearch: () => { search.value += 1 },
            onCheckAi: () => { check.value += 1 },
            onSelectOption: (option) => { selected.value = option.query },
          })],
        )

        return () => h('main', { class: 'panda-result-harness' }, [
          h('section', { id: 'official' }, [
            h(PandaResultCard, { answer: official }),
          ]),
          h('section', { id: 'ai-valid' }, [
            h(PandaResultCard, { answer: aiValid }),
          ]),
          state('clarify', 'clarify', clarifyAnswer),
          state('rejected', 'rejected', {
            ok: false,
            status: 'rejected',
          }),
          state('timeout', 'timeout', {
            ok: false,
            status: 'timeout',
          }),
          state('rate-limited', 'rate_limited', {
            ok: false,
            status: 'rate_limited',
            meta: { retryAfterSeconds: 9 },
          }),
          state('authentication', 'authentication', {
            ok: false,
            status: 'error',
            error: { code: 'authentication_required' },
          }),
          state('offline', 'offline', {
            ok: false,
            status: 'offline',
          }),
          state('no-data', 'no_data', {
            ok: false,
            status: 'fallback',
          }),
          state('pending-unsafe', 'pending_review', pendingUnsafe),
          state('error', 'error', {
            ok: false,
            status: 'error',
          }),
          h('output', { id: 'result-events' }, JSON.stringify({
            retry: retry.value,
            search: search.value,
            check: check.value,
            selected: selected.value,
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

async function startServer() {
  const server = await createServer({
    root: process.cwd(),
    logLevel: 'error',
    server: {
      host: TEST_HOST,
      port: TEST_PORT,
      strictPort: true,
    },
  })

  await server.listen()

  const url = server.resolvedUrls?.local?.find(
    (value) => value.includes(`${TEST_HOST}:${TEST_PORT}`),
  ) || `http://${TEST_HOST}:${TEST_PORT}/`

  return {
    server,
    baseUrl: trimUrl(url),
  }
}

let server
let browser

try {
  writeFileSync(HARNESS_PATH, harness)

  const started = await startServer()
  server = started.server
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
    const errors = []

    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => {
      errors.push(error.message || String(error))
    })

    await page.goto(
      `${started.baseUrl}/${HARNESS_PATH}`,
      { waitUntil: 'networkidle' },
    )

    const official = page.locator('#official')
    assert.match(await official.innerText(), /Nội dung đã duyệt/u)
    assert.match(await official.innerText(), /豆浆/u)
    assert.match(await official.innerText(), /Danh từ/u)
    assert.doesNotMatch(await official.innerText(), /\bnoun\b/u)

    const aiValid = page.locator('#ai-valid')
    const aiValidText = await aiValid.innerText()
    assert.match(aiValidText, /AI gợi ý.*Chưa kiểm duyệt/u)
    assert.match(
      aiValidText,
      /Kết quả này do AI gợi ý và chưa được giáo viên kiểm duyệt/u,
    )
    assert.doesNotMatch(aiValidText, /Nội dung đã duyệt/u)
    assert.match(aiValidText, /下雨/u)

    const clarify = page.locator('#clarify')
    const clarifyText = await clarify.innerText()
    assert.match(clarifyText, /Panda cần bạn chọn đúng nghĩa/u)
    assert.match(clarifyText, /dâu tây/u)
    assert.match(clarifyText, /草莓/u)
    assert.match(clarifyText, /cǎoméi/u)
    assert.match(clarifyText, /đau tay/u)
    assert.match(clarifyText, /手疼/u)
    assert.equal(
      await clarify.locator('.panda-result-state__option').count(),
      2,
    )
    assert.equal(
      await clarify.locator('.panda-result-card').count(),
      0,
    )

    await clarify.getByRole('button', {
      name: /dâu tây.*草莓.*cǎoméi/u,
    }).click()

    const rejected = page.locator('#rejected')
    assert.match(
      await rejected.innerText(),
      /Kết quả chưa đủ tin cậy/u,
    )
    assert.equal(await rejected.locator('.panda-result-card').count(), 0)
    await rejected.getByRole('button', { name: 'Thử lại' }).click()
    await rejected.getByRole('button', { name: 'Tra từ khác' }).click()

    const timeout = page.locator('#timeout')
    assert.match(await timeout.innerText(), /Panda chưa phản hồi kịp/u)
    assert.match(await timeout.innerText(), /Hãy thử lại/u)
    assert.equal(await timeout.locator('.panda-result-card').count(), 0)

    const rateLimited = page.locator('#rate-limited')
    assert.match(await rateLimited.innerText(), /AI bổ sung đang bận/u)
    assert.match(await rateLimited.innerText(), /9 giây/u)
    assert.equal(await rateLimited.locator('.panda-result-card').count(), 0)

    const authentication = page.locator('#authentication')
    assert.match(
      await authentication.innerText(),
      /Phiên đăng nhập cần được xác minh lại/u,
    )
    assert.doesNotMatch(await authentication.innerText(), /Chưa có trong dữ liệu học/u)

    const offline = page.locator('#offline')
    assert.match(
      await offline.innerText(),
      /Không kết nối được AI bổ sung/u,
    )
    assert.equal(await offline.locator('.panda-result-card').count(), 0)
    await offline.getByRole('button', {
      name: 'Kiểm tra lại AI',
    }).click()

    const noData = page.locator('#no-data')
    assert.match(await noData.innerText(), /Chưa có trong dữ liệu học/u)
    assert.equal(await noData.locator('.panda-result-card').count(), 0)
    await noData.getByRole('button', { name: 'Tra từ khác' }).click()

    const pendingUnsafe = page.locator('#pending-unsafe')
    assert.match(
      await pendingUnsafe.innerText(),
      /Gợi ý đang chờ kiểm duyệt/u,
    )
    assert.equal(
      await pendingUnsafe.locator('.panda-result-card').count(),
      0,
    )

    const errorState = page.locator('#error')
    assert.match(
      await errorState.innerText(),
      /Hanyu Panda chưa thể trả lời/u,
    )
    assert.equal(await errorState.locator('.panda-result-card').count(), 0)

    const events = JSON.parse(
      await page.locator('#result-events').innerText(),
    )
    assert.equal(events.retry, 1)
    assert.equal(events.search, 2)
    assert.equal(events.check, 1)
    assert.equal(events.selected, 'dâu tây')

    const headingSize = await rejected.locator('h2').evaluate(
      (node) => Number.parseFloat(getComputedStyle(node).fontSize),
    )
    assert.ok(headingSize <= 22)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth > 1,
    )
    assert.equal(
      overflow,
      false,
      `${viewport.width}: no result-state overflow`,
    )
    assert.deepEqual(
      errors,
      [],
      `${viewport.width}: no result-state browser errors`,
    )

    await context.close()
  }

  console.log('PASS test:ai-result-states')
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
  if (existsSync(HARNESS_PATH)) rmSync(HARNESS_PATH)
}
