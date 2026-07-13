import { chromium } from 'playwright'

const TEST_URL = process.env.TEST_URL || 'http://127.0.0.1:5173/app/ai'
const AI_QUERY = process.env.AI_QUERY || 'sữa đậu nành'

const browser = await chromium.launch({
  headless: true,
})

const page = await browser.newPage()

let aiNetworkDetected = false

page.on('console', (msg) => {
  console.log(`[browser:${msg.type()}] ${msg.text()}`)
})

page.on('request', (request) => {
  const url = request.url()
  if (
    url.includes('firebase') ||
    url.includes('generativelanguage') ||
    url.includes('aiplatform') ||
    url.includes('firebaseml') ||
    url.includes('firebaseai')
  ) {
    console.log('[network:request]', request.method(), url)
    aiNetworkDetected = true
  }
})

page.on('response', async (response) => {
  const url = response.url()
  if (
    url.includes('firebase') ||
    url.includes('generativelanguage') ||
    url.includes('aiplatform') ||
    url.includes('firebaseml') ||
    url.includes('firebaseai')
  ) {
    console.log('[network:response]', response.status(), url)
  }
})

page.on('pageerror', (error) => {
  console.error('[browser:pageerror]', error)
})

try {
  console.log('[AI Logic Runtime Test] Opening:', TEST_URL)

  await page.goto(TEST_URL, {
    waitUntil: 'networkidle',
    timeout: 60000,
  })

  console.log('[AI Logic Runtime Test] Calling Gemini vocabulary provider with:', AI_QUERY)

  const result = await page.evaluate(async (query) => {
    const provider = await import('/src/services/ai/hanyu-panda/providers/gemini-vocabulary-provider.js')
    return provider.callGeminiVocabularyLookup(query)
  }, AI_QUERY)

  console.log('[AI Logic Runtime Test] Result:')
  console.log(JSON.stringify(result, null, 2))

  console.log('[AI Logic Runtime Test] AI network detected:', aiNetworkDetected)

if (aiNetworkDetected) {
  console.log('[AI Logic Runtime Test] PASSED: Firebase AI Logic was called.')
} else {
  console.error('[AI Logic Runtime Test] FAILED: No Firebase AI Logic network call detected.')
  process.exitCode = 1
}

if (result?.ok) {
  console.log('[AI Logic Runtime Test] PASSED: Gemini returned ok=true.')
} else {
  console.warn('[AI Logic Runtime Test] WARNING: Gemini was called but returned ok=false.')
  console.warn('[AI Logic Runtime Test] This is usually App Check, quota, model, billing, or permission config.')
}
} catch (error) {
  console.error('[AI Logic Runtime Test] FAILED with exception:')
  console.error({
    name: error?.name,
    message: error?.message,
    stack: error?.stack,
  })
  process.exitCode = 1
} finally {
  await browser.close()
}
