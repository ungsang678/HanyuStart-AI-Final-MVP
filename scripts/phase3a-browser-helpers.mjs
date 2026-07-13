import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

export const HOST = '127.0.0.1'
export const LESSON_ID = 'lesson-my-family'
export const UTF8_BAD_PATTERN = /ChÃ†|Ãƒ|Ã‚|ï¿½|�|Luy\?n|c\?u|\?iá»ƒm|Nh\?/i
export const REQUIRED_UTF8_LABELS = [
  'Điểm Quiz tốt nhất',
  'Ôn từ vựng',
  'Luyện mẫu câu',
  'Luyện hội thoại',
  'Ôn tập tổng hợp',
  'Cần ôn lại',
  'Đang yếu',
  'Đã vững',
  'Đang học',
  'Chưa luyện',
  'Chính xác',
  'Chưa chính xác',
  'Đang lưu kết quả',
  'Câu tiếp theo',
  'Luyện lượt mới',
  'Quay lại bài học',
  'Mẹo học hôm nay',
  'Tra cứu và giải thích tiếng Trung',
]

export function parseEnv(path = '.env.seed.local') {
  const values = {}
  if (!existsSync(path)) return values
  for (const row of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = row.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index < 1) continue
    let value = trimmed.slice(index + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
    values[trimmed.slice(0, index).trim()] = value
  }
  return values
}

export function learnerCredentials() {
  const local = parseEnv()
  const email = process.env.HANYU_TEST_LEARNER_EMAIL || local.SEED_USER_EMAIL
  const password = process.env.HANYU_TEST_LEARNER_PASSWORD || local.SEED_USER_PASSWORD
  assert.ok(email && password, 'secure learner test account is required')
  return { email, password }
}

export async function startVite(port) {
  try {
    const server = await createServer({
      root: process.cwd(),
      logLevel: 'error',
      server: { host: HOST, port, strictPort: true },
    })
    await server.listen()
    return { server, origin: 'http://' + HOST + ':' + port }
  } catch (error) {
    if (/EADDRINUSE|Port .* is already in use/i.test(String(error?.message || error))) {
      throw new Error('Local test port ' + port + ' is occupied. Stop the stale Vite/browser test process and retry.')
    }
    throw error
  }
}

export async function closeWithin(label, closeFn, timeoutMs = 5000) {
  if (!closeFn) return
  await Promise.race([
    Promise.resolve().then(closeFn).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ])
}

export async function openBrowser(viewport = { width: 390, height: 844 }) {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.setDefaultNavigationTimeout(30_000)
  return { browser, context, page }
}

export function attachQualityGuards(page, { origin = '', practiceTracker = null, disallowLocalhost = false } = {}) {
  const issues = []
  const network = { workerCalls: 0, practiceWorkerCalls: 0, localhost: 0, firestore403: 0, asset404: 0 }
  page.on('pageerror', (error) => issues.push('pageerror:' + error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/recaptcha|content security policy|ERR_ABORTED/i.test(message.text())) {
      issues.push('console:' + message.text())
    }
  })
  page.on('request', (request) => {
    const url = request.url()
    if (disallowLocalhost && /localhost|127\.0\.0\.1/.test(url) && origin && !url.startsWith(origin)) {
      network.localhost += 1
      issues.push('localhost:' + new URL(url).origin)
    }
    if (/hanyu-panda-ai-proxy|\/(?:vocabulary|translate|study-tip|explain)(?:$|[?#/])/.test(url)) {
      network.workerCalls += 1
      if (practiceTracker?.active) network.practiceWorkerCalls += 1
    }
  })
  page.on('response', (response) => {
    const url = response.url()
    const status = response.status()
    if (status === 403 && url.includes('firestore.googleapis.com')) {
      network.firestore403 += 1
      issues.push('firestore403')
    }
    if (status === 404 && origin && url.startsWith(origin)) {
      network.asset404 += 1
      issues.push('asset404:' + url.split('?')[0])
    }
  })
  return { issues, network }
}

export async function loginLearner(page, origin, redirectPath = '/app/home') {
  const credentials = learnerCredentials()
  const redirect = encodeURIComponent(redirectPath)
  await page.goto(origin + '/login?redirect=' + redirect, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.locator('#login-email').fill(credentials.email)
  await page.locator('#login-password').fill(credentials.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL((url) => url.pathname === redirectPath, { timeout: 30_000 })
  await page.locator('#app').waitFor({ state: 'visible', timeout: 15_000 })
  return credentials
}

export async function gotoApp(page, origin, path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.locator('#app').waitFor({ state: 'visible', timeout: 15_000 })
}

export async function assertNoOverflow(page, label = page.url()) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  assert.equal(overflow, false, 'horizontal overflow on ' + label)
}

export async function scanRenderedUtf8(page, label = page.url()) {
  const text = await page.locator('body').innerText({ timeout: 15_000 })
  assert.equal(UTF8_BAD_PATTERN.test(text), false, 'rendered learner mojibake on ' + label)
  return text
}

function shortId(value = '') {
  const text = String(value || '')
  if (!text) return 'none'
  return text.length <= 12 ? text : text.slice(0, 6) + '…' + text.slice(-4)
}

async function waitForPracticeCondition(name, fn, timeoutMs = 5000, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    last = await fn()
    if (last?.ok) return last.value
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(name + ' timed out' + (last?.diagnostic ? ': ' + last.diagnostic : ''))
}

export async function readPracticeQuestionState(page) {
  const card = page.getByTestId('practice-question')
  await card.waitFor({ state: 'visible', timeout: 15_000 })
  const submit = page.getByTestId('practice-submit')
  const feedback = page.getByTestId('practice-feedback')
  const persistence = page.getByTestId('practice-persistence-state')
  const submitCount = await submit.count()
  const feedbackCount = await feedback.count()
  const persistenceCount = await persistence.count()
  const testIds = await page.locator('[data-testid]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')).filter(Boolean))
  return {
    url: page.url(),
    questionId: await card.getAttribute('data-question-id'),
    questionType: await card.getAttribute('data-question-type'),
    sessionIndex: await card.getAttribute('data-session-index'),
    submitState: await card.getAttribute('data-submit-state'),
    persistenceState: await card.getAttribute('data-persistence-state'),
    attemptId: await card.getAttribute('data-attempt-id'),
    submitVisible: submitCount > 0,
    submitDisabled: submitCount ? await submit.first().isDisabled() : null,
    feedbackVisible: feedbackCount > 0,
    feedbackText: feedbackCount ? (await feedback.first().innerText()).slice(0, 220) : '',
    persistenceVisible: persistenceCount > 0,
    testIds: [...new Set(testIds)].join(','),
  }
}

export function formatPracticeDiagnostic(state, prefix = 'practice question failure') {
  return [
    prefix,
    'url=' + state.url,
    'question=' + shortId(state.questionId),
    'type=' + (state.questionType || 'unknown'),
    'index=' + (state.sessionIndex || 'unknown'),
    'submitState=' + (state.submitState || 'unknown'),
    'persistenceState=' + (state.persistenceState || 'unknown'),
    'submitDisabled=' + String(state.submitDisabled),
    'feedbackVisible=' + String(state.feedbackVisible),
    'testIds=' + state.testIds,
    state.feedbackText ? 'feedback=' + state.feedbackText : '',
  ].filter(Boolean).join(' | ')
}

async function waitForSubmitEnabled(page, stateHint) {
  const submit = page.getByTestId('practice-submit')
  await waitForPracticeCondition('practice submit enabled', async () => {
    const state = await readPracticeQuestionState(page)
    const visible = await submit.count() > 0
    const disabled = visible ? await submit.first().isDisabled() : true
    return {
      ok: visible && !disabled,
      value: state,
      diagnostic: formatPracticeDiagnostic(state, stateHint),
    }
  }, 5000)
}

export async function answerCurrentPracticeQuestion(page) {
  const card = page.getByTestId('practice-question')
  const state = await readPracticeQuestionState(page)
  const type = state.questionType
  if (!type) throw new Error(formatPracticeDiagnostic(state, 'missing data-question-type'))

  if (type === 'multiple_choice' || type === 'listening_choice') {
    const option = card.locator('.answer-option:not([disabled])').first()
    if (!await option.count()) throw new Error(formatPracticeDiagnostic(state, 'no enabled answer option'))
    await option.click()
  } else if (type === 'fill_blank') {
    const input = card.locator('input, textarea').first()
    if (!await input.count()) throw new Error(formatPracticeDiagnostic(state, 'no fill_blank input'))
    await input.fill('答案')
  } else if (type === 'sentence_order') {
    const options = card.locator('.answer-option:not([disabled])')
    const count = await options.count()
    if (!count) throw new Error(formatPracticeDiagnostic(state, 'no sentence_order tokens'))
    for (let index = 0; index < count; index += 1) await options.nth(index).click()
  } else if (type === 'matching') {
    const selects = card.locator('select')
    const count = await selects.count()
    if (!count) throw new Error(formatPracticeDiagnostic(state, 'no matching select rows'))
    for (let index = 0; index < count; index += 1) {
      const select = selects.nth(index)
      const value = await select.evaluate((node) => Array.from(node.options).find((option) => option.value)?.value || '')
      if (!value) throw new Error(formatPracticeDiagnostic(state, 'matching select has no non-empty option'))
      await select.selectOption(value)
    }
  } else {
    throw new Error(formatPracticeDiagnostic(state, 'unsupported question type'))
  }

  await waitForSubmitEnabled(page, 'answer did not enable submit')
  return readPracticeQuestionState(page)
}

export const choosePracticeAnswer = answerCurrentPracticeQuestion

export async function readQuizQuestionState(page) {
  const card = page.getByTestId('quiz-question')
  await card.waitFor({ state: 'visible', timeout: 15_000 })
  const submit = page.getByTestId('quiz-submit')
  const confirmation = page.getByTestId('quiz-confirmation')
  const testIds = await page.locator('[data-testid]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')).filter(Boolean))
  const submitCount = await submit.count()
  return {
    url: page.url(),
    questionId: await card.getAttribute('data-question-id'),
    questionType: await card.getAttribute('data-question-type'),
    questionIndex: await card.getAttribute('data-question-index'),
    submitState: await card.getAttribute('data-submit-state'),
    submitVisible: submitCount > 0,
    submitDisabled: submitCount ? await submit.first().isDisabled() : null,
    confirmationVisible: await confirmation.count() > 0,
    testIds: [...new Set(testIds)].join(','),
  }
}

export function formatQuizDiagnostic(state, prefix = 'quiz question failure') {
  return [
    prefix,
    'url=' + state.url,
    'question=' + shortId(state.questionId),
    'type=' + (state.questionType || 'unknown'),
    'index=' + (state.questionIndex || 'unknown'),
    'submitState=' + (state.submitState || 'unknown'),
    'submitDisabled=' + String(state.submitDisabled),
    'confirmationVisible=' + String(state.confirmationVisible),
    'testIds=' + state.testIds,
  ].filter(Boolean).join(' | ')
}

export async function answerCurrentQuizQuestion(page, { strategy = 'first' } = {}) {
  const card = page.getByTestId('quiz-question')
  const state = await readQuizQuestionState(page)
  const type = state.questionType
  if (!type) throw new Error(formatQuizDiagnostic(state, 'missing data-question-type'))
  if (type !== 'multiple_choice' && type !== 'listening_choice') {
    throw new Error(formatQuizDiagnostic(state, 'unsupported quiz question type'))
  }

  const options = card.locator('.answer-option:not([disabled])')
  const count = await options.count()
  if (!count) throw new Error(formatQuizDiagnostic(state, 'no quiz answer option'))
  const index = strategy === 'last' ? count - 1 : 0
  await options.nth(index).click()

  const submit = page.getByTestId('quiz-submit')
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const ready = await readQuizQuestionState(page)
    if (ready.submitVisible && ready.submitDisabled === false) return ready
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(formatQuizDiagnostic(await readQuizQuestionState(page), 'answer did not enable quiz submit'))
}

export async function answerQuizCurrent(page) {
  await answerCurrentQuizQuestion(page)
  await page.getByTestId('quiz-submit').click()
}

export async function readPracticedCount(page) {
  const text = await page.locator('.lesson-detail-stats').innerText({ timeout: 15_000 })
  const match = text.match(/Đã luyện\s+(\d+)\s*\/\s*(\d+)/)
  assert.ok(match, 'lesson stats expose practiced count')
  return { practiced: Number(match[1]), total: Number(match[2]) }
}

export async function step(name, fn) {
  try {
    return await fn()
  } catch (error) {
    error.message = '[' + name + '] ' + error.message
    throw error
  }
}
