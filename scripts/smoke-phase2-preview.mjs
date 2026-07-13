import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = String(process.argv[2] || '').replace(/\/$/, '')
const smokeOnly = process.argv.includes('--smoke-only')
const allowRejected = process.argv.includes('--allow-rejected')
const workerOrigin = 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev'
const allowedOrigins = [
  /^https:\/\/hanyustart-ai--phase(?:2(?:c|-ai-final)?|3a)-[a-z0-9]+\.web\.app$/,
  /^https:\/\/hanyustart-ai\.web\.app$/,
  /^https:\/\/hanyustart-ai\.firebaseapp\.com$/,
]

assert.ok(origin, 'Usage: node scripts/smoke-phase2-preview.mjs <exact-origin> [--smoke-only]')
assert.ok(allowedOrigins.some((pattern) => pattern.test(origin)), 'Origin must be the exact Phase 2/3 Preview or a configured live Firebase origin.')

function parseEnv(path) {
  const env = {}
  for (const row of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = row.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index === -1) continue
    const key = trimmed.slice(0, index).trim()
    let value = trimmed.slice(index + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
    env[key] = value
  }
  return env
}

const seedEnv = parseEnv('.env.seed.local')
const credentials = {
  learner: { email: seedEnv.SEED_USER_EMAIL, password: seedEnv.SEED_USER_PASSWORD },
  admin: { email: seedEnv.SEED_ADMIN_EMAIL, password: seedEnv.SEED_ADMIN_PASSWORD },
}
for (const [role, account] of Object.entries(credentials)) {
  assert.ok(account.email && account.password, role + ' smoke credentials are configured')
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options)
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  return { response, text, json }
}

const health = await fetchJson(workerOrigin + '/health', { headers: { Origin: origin } })
assert.equal(health.response.status, 200, 'Worker /health accepts the supplied origin')
assert.equal(health.json?.ok, true, 'Worker /health returns ok')
assert.equal(health.response.headers.get('access-control-allow-origin'), origin, 'Worker CORS matches the exact supplied origin')

const browser = await chromium.launch({ headless: true })
let context = await browser.newContext({ viewport: { width: 390, height: 844 } })
const runtime = {
  badRequests: [],
  badResponses: [],
  consoleErrors: [],
  pageErrors: [],
  healthRequests: 0,
  vocabularyRequests: 0,
}

function expectedThirdPartyNoise(url) {
  return /https:\/\/www\.google\.com\/recaptcha\/enterprise\/clr/.test(url)
}

function expectedRejectedWorkerConsole(text, location) {
  return allowRejected
    && location === workerOrigin + '/vocabulary'
    && /Failed to load resource: the server responded with a status of 422/.test(text)
}

function expectedThirdPartyConsoleNoise(text, location) {
  return /recaptcha/i.test(text + ' ' + location)
    || (text.includes('https://www.google.com/') && text.includes('report-only Content Security Policy directive'))
}

function safeUrl(url) {
  try {
    const parsed = new URL(url)
    return parsed.origin + parsed.pathname
  } catch {
    return String(url || '')
  }
}

function firestoreRequestKind(response) {
  const body = response.request().postData() || ''
  if (body.includes('aiDailyUsage')) return ' aiDailyUsage'
  if (body.includes('aiUsageLogs')) return ' aiUsageLogs'
  if (body.includes('aiVocabularyDrafts')) return ' aiVocabularyDrafts'
  if (body.includes('knowledgeGaps')) return ' knowledgeGaps'
  return ''
}

function trackPage(page) {
  page.on('pageerror', (error) => runtime.pageErrors.push(error.message || String(error)))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    let location = ''
    try {
      const parsed = new URL(message.location().url)
      location = parsed.origin + parsed.pathname
    } catch {}
    if (!expectedThirdPartyConsoleNoise(text, location) && !expectedRejectedWorkerConsole(text, location)) {
      runtime.consoleErrors.push(text + (location ? ' @ ' + location : ''))
    }
  })
  page.on('request', (request) => {
    const url = request.url()
    if (/localhost|127\.0\.0\.1/i.test(url)) runtime.badRequests.push(url)
    if (url.startsWith('http://')) runtime.badRequests.push('mixed-content ' + url)
    if (url.startsWith(workerOrigin + '/health')) runtime.healthRequests += 1
    if (url.startsWith(workerOrigin + '/vocabulary')) runtime.vocabularyRequests += 1
  })
  page.on('response', (response) => {
    const url = response.url()
    const status = response.status()
    const contentType = response.headers()['content-type'] || ''
    const relevant = url.startsWith(origin) || url.startsWith(workerOrigin) || url.includes('firestore.googleapis.com')
    const expectedRejectedWorker = allowRejected && status === 422 && url.startsWith(workerOrigin + '/vocabulary')
    if (relevant && status >= 400 && !expectedThirdPartyNoise(url) && !expectedRejectedWorker) runtime.badResponses.push(String(status) + ' ' + safeUrl(url) + (url.includes('firestore.googleapis.com') ? firestoreRequestKind(response) : ''))
    if (status === 404 && (url.includes('/assets/') || /\.(?:js|css)(?:$|\?)/.test(url))) runtime.badResponses.push('asset-404 ' + safeUrl(url))
    if (/\.js(?:$|\?)/.test(url) && !/javascript|ecmascript/i.test(contentType)) runtime.badResponses.push('bad-js-mime ' + contentType + ' ' + safeUrl(url))
    if (/\.css(?:$|\?)/.test(url) && !/css/i.test(contentType)) runtime.badResponses.push('bad-css-mime ' + contentType + ' ' + safeUrl(url))
  })
  return page
}

async function newPage() {
  return trackPage(await context.newPage())
}

async function assertRouteLoads(path) {
  const page = await newPage()
  await page.goto(origin + path, { waitUntil: 'networkidle', timeout: 30000 })
  assert.ok((await page.locator('#app').innerHTML()).trim(), path + ': #app is populated')
  await page.close()
}

async function login(account, redirect) {
  const page = await newPage()
  await page.goto(origin + '/login?redirect=' + encodeURIComponent(redirect), { waitUntil: 'networkidle', timeout: 30000 })
  await page.locator('#login-email').fill(account.email)
  await page.locator('#login-password').fill(account.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForFunction((target) => window.location.pathname === target || window.location.pathname === '/unauthorized', redirect, { timeout: 30000 })
  return page
}

async function assertNoOverflow(page, viewport) {
  await page.setViewportSize(viewport)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  assert.equal(overflow, false, 'no horizontal overflow at ' + viewport.width + 'x' + viewport.height)
}

async function performLookup(page, query) {
  const input = page.locator('#panda-lookup-input')
  const progress = page.locator('#panda-lookup-progress')
  const submit = page.locator('.panda-lookup__form button[type="submit"]')
  const beforeCalls = runtime.vocabularyRequests
  await input.fill(query)
  await submit.click()
  await progress.waitFor({ state: 'visible', timeout: 15000 })
  assert.equal(await submit.isDisabled(), true, 'lookup submit is disabled while the request is active')
  await progress.waitFor({ state: 'hidden', timeout: 60000 })
  const result = page.locator('.panda-result-card, .panda-result-state').last()
  await result.waitFor({ state: 'visible', timeout: 15000 })
  return { result, workerCalls: runtime.vocabularyRequests - beforeCalls }
}

try {
  await assertRouteLoads('/')
  await assertRouteLoads('/login')

  const learnerPage = await login(credentials.learner, '/app/ai')
  assert.equal(new URL(learnerPage.url()).pathname, '/app/ai', 'learner reaches /app/ai')
  assert.equal(await learnerPage.locator('[role="tab"]').count(), 0, '/app/ai has no lookup/practice mode switch')
  assert.equal(await learnerPage.locator('.panda-practice').count(), 0, '/app/ai does not render Panda Practice')
  assert.ok(await learnerPage.locator('.panda-page-header h1').count(), '/app/ai renders the lookup-only Panda heading')
  assert.equal((await learnerPage.locator('body').innerText()).includes('Chat m\u1edbi'), false, '/app/ai does not expose chat history architecture')
  await learnerPage.waitForSelector('.panda-health--ready', { timeout: 15000 })
  assert.equal(await learnerPage.locator('.panda-health--operational').count(), 0, 'health alone does not claim operational inference')

  const trusted = await performLookup(learnerPage, 's\u1eefa \u0111\u1eadu n\u00e0nh')
  assert.equal(trusted.workerCalls, 0, 'trusted vocabulary hit makes zero Worker calls')
  assert.ok(await trusted.result.locator('.panda-result-card__trust').filter({ hasText: 'N\u1ed9i dung \u0111\u00e3 duy\u1ec7t' }).count(), 'trusted vocabulary uses the approved-content badge')
  assert.ok(await trusted.result.locator('.panda-result-card__vocabulary').count(), 'trusted vocabulary renders a structured card')

  const external = await performLookup(learnerPage, 'tr\u1eddi m\u01b0a')
  assert.ok(external.workerCalls <= 1, 'pending-draft reuse or lookup uses at most one Worker vocabulary call')
  assert.equal(await external.result.evaluate((node) => node.classList.contains('panda-result-card')), true, 'valid external vocabulary remains a structured result, not a fallback card; workerCalls=' + external.workerCalls + '; text=' + (await external.result.innerText()))
  assert.ok(await external.result.locator('.panda-result-card__trust').filter({ hasText: 'AI g\u1ee3i \u00fd' }).count(), 'external result is labelled unreviewed')
  assert.ok(await external.result.locator('.panda-result-card__review-note').count(), 'external result exposes the learner-safe review note')
  assert.equal(await external.result.locator('.panda-result-state').count(), 0, 'valid external result is not rendered as a failure state')
  assert.equal(await external.result.locator('.panda-result-card__trust').filter({ hasText: 'N\u1ed9i dung \u0111\u00e3 duy\u1ec7t' }).count(), 0, 'external result is never presented as approved')
  if (!smokeOnly) {
    const liveInference = await performLookup(learnerPage, 'qu\u1ea3 b\u01b0ởi')
    assert.equal(liveInference.workerCalls, 1, 'verified eligible vocabulary miss makes exactly one Worker call')
    const structuredExternalResult = await liveInference.result.evaluate((node) => node.classList.contains('panda-result-card'))
    if (structuredExternalResult) {
      assert.ok(await liveInference.result.locator('.panda-result-card__trust').filter({ hasText: 'AI g\u1ee3i \u00fd' }).count(), 'live Worker result is labelled unreviewed')
      assert.ok(await liveInference.result.locator('.panda-result-card__review-note').count(), 'live Worker result includes the review note')
      await learnerPage.waitForSelector('.panda-health--operational', { timeout: 10000 })
    } else {
      assert.equal(allowRejected, true, 'valid Worker output must render a structured vocabulary result')
      assert.equal(await liveInference.result.evaluate((node) => node.classList.contains('panda-result-state')), true, 'rejected Worker output renders a compact result state')
      assert.match(await liveInference.result.innerText(), /Ch\u01b0a th\u1ec3 x\u00e1c minh k\u1ebft qu\u1ea3/, 'rejected Worker output has learner-safe copy')
      assert.doesNotMatch(await liveInference.result.innerText(), /Ngh\u0129a|T\u1eeb lo\u1ea1i/, 'rejected Worker output has no fake vocabulary fields')
      await learnerPage.waitForSelector('.panda-health--degraded', { timeout: 10000 })
    }
  }

  const translation = await performLookup(learnerPage, 'd\u1ecbch t\u00f4i th\u00edch u\u1ed1ng tr\u00e0')
  assert.equal(translation.workerCalls, 0, 'translation does not call the vocabulary Worker endpoint')
  assert.ok(await translation.result.locator('.panda-result-card__translation').count(), 'translation renders a structured translation result')
  assert.match(await translation.result.innerText(), /\u6211\u559c\u6b22\u559d\u8336/, 'translation preserves the verb in the Chinese result')

  assert.equal(await learnerPage.locator('.panda-practice').count(), 0, 'lookup page does not own practice')
  await assertNoOverflow(learnerPage, { width: 390, height: 844 })
  await assertNoOverflow(learnerPage, { width: 360, height: 800 })
  await learnerPage.close()

  await context.close()
  context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const adminPage = await login(credentials.admin, '/admin/ai-drafts')
  assert.equal(new URL(adminPage.url()).pathname, '/admin/ai-drafts', 'admin reaches AI Draft Review')
  await adminPage.waitForTimeout(5000)
  const draftSearch = adminPage.locator('input[placeholder*="T\u00ecm"]').first()
  await draftSearch.fill('tr\u1eddi m\u01b0a')
  await adminPage.waitForTimeout(1000)
  const draftRows = adminPage.locator('.admin-ai-drafts-review__row')
  assert.ok(await draftRows.count(), 'validated AI result is persisted as a pending draft for review')
  assert.match(await adminPage.locator('body').innerText(), /(?:Validation h\u1ee3p l\u1ec7|\u0110\u1ea1t ki\u1ec3m tra t\u1ef1 \u0111\u1ed9ng)/, 'draft review shows an effective valid validation state')
  assert.ok(await adminPage.getByRole('button', { name: /Duy\u1ec7t/ }).count(), 'draft review retains its approval control')
  await adminPage.close()

  assert.ok(runtime.healthRequests >= 1, 'the learner page calls Worker /health')
  assert.deepEqual(runtime.badRequests, [], 'no localhost or mixed-content runtime request')
  assert.deepEqual(runtime.badResponses, [], 'no required-flow 4xx, 403, asset 404 or MIME mismatch')
  assert.deepEqual(runtime.consoleErrors, [], 'no browser console errors in the required flow')
  assert.deepEqual(runtime.pageErrors, [], 'no uncaught page errors in the required flow')
  console.log('PASS Phase 2 authenticated browser smoke: ' + origin + (smokeOnly ? ' (smoke-only)' : ''))
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
}
