import assert from 'node:assert/strict'
import { existsSync, rmSync, writeFileSync } from 'node:fs'

import { chromium } from 'playwright'
import { createServer } from 'vite'

const TEST_HOST = '127.0.0.1'
const TEST_PORT = 5177
const HARNESS_PATH = 'panda-result-states-harness.html'
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }]

const harness = String.raw`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><div id="app"></div><script type="module">
  import '/src/styles/tokens.css'
  import '/src/styles/base.css'
  import PandaResultCard from '/src/components/ai/panda/PandaResultCard.vue'
  import PandaResultState from '/src/components/ai/panda/PandaResultState.vue'
  import { createApp, h, ref } from 'vue'

  const official = {
    ok: true, type: 'vocabulary', status: 'success', source: 'official_firestore', title: 'Từ vựng: 豆浆',
    data: { vocabulary: { hanzi: '豆浆', pinyin: 'dòujiāng', meaningVi: 'sữa đậu nành', wordType: 'noun' } },
    examples: [{ zh: '我每天早上喝一杯豆浆。', pinyin: 'Wǒ měitiān zǎoshang hē yì bēi dòujiāng.', vi: 'Tôi uống một cốc sữa đậu nành mỗi sáng.' }], tips: [],
  }
  const ai = {
    ok: true, type: 'vocabulary', status: 'pending_review', source: 'cloudflare_workers_ai', title: 'Từ vựng: 下雨',
    data: { vocabulary: { hanzi: '下雨', pinyin: 'xiàyǔ', meaningVi: 'trời mưa; có mưa', wordType: 'verb' } },
    examples: [{ zh: '今天下午可能会下雨。', pinyin: 'Jīntiān xiàwǔ kěnéng huì xiàyǔ.', vi: 'Chiều nay có thể sẽ mưa.' }], tips: [],
  }
  const App = {
    setup() {
      const retry = ref(0); const search = ref(0); const check = ref(0)
      return () => h('main', { class: 'panda-result-harness' }, [
        h('section', { id: 'official' }, [h(PandaResultCard, { answer: official })]),
        h('section', { id: 'ai-valid' }, [h(PandaResultCard, { answer: ai })]),
        h('section', { id: 'verification' }, [h(PandaResultState, { kind: 'verification', onRetry: () => retry.value += 1, onSearch: () => search.value += 1 })]),
        h('section', { id: 'offline' }, [h(PandaResultState, { kind: 'offline', onCheckAi: () => check.value += 1 })]),
        h('output', { id: 'result-events' }, String(retry.value) + '/' + String(search.value) + '/' + String(check.value)),
      ])
    },
  }
  createApp(App).mount('#app')
</script></body></html>`

function trim(url) { return url.endsWith('/') ? url.slice(0, -1) : url }
async function startServer() {
  const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { host: TEST_HOST, port: TEST_PORT, strictPort: true } })
  await server.listen()
  const url = server.resolvedUrls?.local?.find((value) => value.includes(TEST_HOST + ':' + TEST_PORT)) || 'http://' + TEST_HOST + ':' + TEST_PORT + '/'
  return { server, baseUrl: trim(url) }
}

let server
let browser
try {
  writeFileSync(HARNESS_PATH, harness)
  const started = await startServer()
  server = started.server
  browser = await chromium.launch({ headless: true })

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    const errors = []
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('pageerror', (error) => errors.push(error.message || String(error)))
    await page.goto(started.baseUrl + '/' + HARNESS_PATH, { waitUntil: 'networkidle' })

    const official = page.locator('#official')
    await assert.doesNotReject(official.waitFor())
    assert.match(await official.innerText(), /Nội dung đã duyệt/)
    assert.match(await official.innerText(), /豆浆/)

    const ai = page.locator('#ai-valid')
    const aiText = await ai.innerText()
    assert.match(aiText, /AI gợi ý.*Chưa kiểm duyệt/u)
    assert.match(aiText, /Kết quả này do AI gợi ý và chưa được giáo viên kiểm duyệt/u)
    assert.doesNotMatch(aiText, /Nội dung đã duyệt/)
    assert.match(aiText, /下雨/)

    const verification = page.locator('#verification')
    const verificationText = await verification.innerText()
    assert.match(verificationText, /Chưa thể xác minh kết quả/)
    assert.match(verificationText, /AI đã phản hồi nhưng kết quả chưa đủ tin cậy/u)
    assert.equal(await verification.locator('.panda-result-card').count(), 0, 'validation failure never uses structured result card')
    assert.equal(await verification.locator('.panda-result-card__details').count(), 0, 'validation failure has no fake meaning or word type')
    const verificationSize = await verification.locator('h2').evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize))
    assert.ok(verificationSize <= 22, 'validation heading stays compact')
    await verification.getByRole('button', { name: 'Thử lại' }).click()
    await verification.getByRole('button', { name: 'Tra từ khác' }).click()

    const offline = page.locator('#offline')
    assert.match(await offline.innerText(), /AI bổ sung tạm ngắt/)
    assert.match(await offline.innerText(), /Chưa có trong dữ liệu học/u)
    assert.equal(await offline.locator('.panda-result-card').count(), 0, 'offline state never uses structured result card')
    await offline.getByRole('button', { name: 'Kiểm tra lại AI' }).click()
    assert.equal(await page.locator('#result-events').innerText(), '1/1/1', 'state actions emit their correct events')

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth > 1)
    assert.equal(overflow, false, viewport.width + ': no result-state overflow')
    assert.deepEqual(errors, [], viewport.width + ': no result-state console errors')
    await context.close()
    console.log('PASS result states ' + viewport.width + 'x' + viewport.height)
  }
  console.log('PASS test:ai-result-states')
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
  if (existsSync(HARNESS_PATH)) rmSync(HARNESS_PATH)
}
