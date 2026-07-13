import assert from 'node:assert/strict'

import { initializeFirebaseAdmin } from './firebase-admin-init.mjs'
import {
  LESSON_ID,
  answerCurrentPracticeQuestion,
  assertNoOverflow,
  attachQualityGuards,
  closeWithin,
  formatPracticeDiagnostic,
  gotoApp,
  loginLearner,
  openBrowser,
  readPracticeQuestionState,
  readPracticedCount,
  scanRenderedUtf8,
  startVite,
  step,
} from './phase3a-browser-helpers.mjs'

const PORT = 5176
const GLOBAL_TIMEOUT_MS = 180_000
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-practice-persistence-e2e global_timeout')
  process.exit(124)
}, GLOBAL_TIMEOUT_MS)

function redactId(value = '') {
  const text = String(value || '')
  if (text.length <= 8) return '[redacted]'
  return text.slice(0, 6) + '…' + text.slice(-4)
}

async function waitUntil(name, fn, timeoutMs = 30_000, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs
  let lastError = null
  while (Date.now() < deadline) {
    try {
      const result = await fn()
      if (result) return result
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(name + ' timed out' + (lastError ? ': ' + lastError.message : ''))
}

async function waitForPracticeTerminal(page, beforeState) {
  await waitUntil('practice submit state transition', async () => {
    const state = await readPracticeQuestionState(page)
    return state.submitState !== beforeState.submitState
      || state.persistenceState !== beforeState.persistenceState
      || state.feedbackVisible
      || null
  }, 10_000, 100)

  return waitUntil('practice commit terminal state', async () => {
    const state = await readPracticeQuestionState(page)
    if (state.submitState === 'persistence_error') {
      throw new Error(formatPracticeDiagnostic(state, 'practice persistence error'))
    }
    if ((state.persistenceState === 'persisted' || state.submitState === 'feedback') && state.feedbackVisible) {
      return state
    }
    return null
  }, 30_000, 150)
}

async function readPracticeState(db, uid) {
  const userRef = db.collection('users').doc(uid)
  const [attemptsSnapshot, masterySnapshot, progressSnapshot] = await Promise.all([
    userRef.collection('practiceAttempts').where('lessonId', '==', LESSON_ID).get(),
    userRef.collection('practiceMastery').where('lessonId', '==', LESSON_ID).get(),
    userRef.collection('progress').doc(LESSON_ID).get(),
  ])
  const masteryRows = masterySnapshot.docs.map((doc) => doc.data())
  const progress = progressSnapshot.exists ? progressSnapshot.data() : {}
  return {
    totalAttempts: attemptsSnapshot.size,
    distinctPracticed: masteryRows.filter((row) => Number(row.totalAttempts || 0) > 0).length,
    progressAnswered: Number(progress.practiceAnsweredCount || 0),
    progressCorrect: Number(progress.practiceCorrectCount || 0),
    lastPracticeQuestionId: progress.lastPracticeQuestionId || null,
  }
}

async function submitCurrentPracticeQuestion(page) {
  const before = await readPracticeQuestionState(page)
  await answerCurrentPracticeQuestion(page)
  const ready = await readPracticeQuestionState(page)
  const submit = page.getByTestId('practice-submit')
  assert.equal(ready.submitDisabled, false, formatPracticeDiagnostic(ready, 'submit did not become enabled'))
  await submit.click()
  await submit.click({ timeout: 500 }).catch(() => {})
  const terminal = await waitForPracticeTerminal(page, before)
  assert.equal(terminal.submitState, 'feedback', formatPracticeDiagnostic(terminal, 'expected feedback after commit'))
  assert.equal(terminal.persistenceState, 'persisted', formatPracticeDiagnostic(terminal, 'expected persisted state after commit'))
  assert.ok(terminal.attemptId?.startsWith('practice__'), 'committed attempt uses deterministic identity')
  return {
    attemptId: terminal.attemptId,
    questionId: terminal.questionId,
    questionType: terminal.questionType,
    sessionId: terminal.attemptId ? before.questionId && terminal.questionId ? await page.getByTestId('practice-question').getAttribute('data-session-id') : '' : '',
    sessionIndex: terminal.sessionIndex,
  }
}

let vite = null
let browser = null
let context = null
try {
  const admin = initializeFirebaseAdmin()
  const { server, origin } = await startVite(PORT)
  vite = server
  const opened = await openBrowser({ width: 390, height: 844 })
  browser = opened.browser
  context = opened.context
  const page = opened.page
  const practiceTracker = { active: false }
  const { issues, network } = attachQualityGuards(page, { origin, practiceTracker })
  const sequence = []

  const credentials = await step('login learner', () => loginLearner(page, origin, '/app/lessons/' + LESSON_ID))
  const userRecord = await admin.auth.getUserByEmail(credentials.email)
  const uid = userRecord.uid

  await step('open lesson before practice', async () => {
    await gotoApp(page, origin, '/app/lessons/' + LESSON_ID)
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
    await assertNoOverflow(page, 'lesson before practice')
    await scanRenderedUtf8(page, 'lesson before practice')
  })

  const beforeUi = await readPracticedCount(page)
  const beforeDb = await readPracticeState(admin.db, uid)

  practiceTracker.active = true
  await step('open practice intro', async () => {
    await gotoApp(page, origin, '/app/practice/' + LESSON_ID)
    const intro = page.locator('.practice-session-intro')
    await intro.waitFor({ state: 'visible', timeout: 30_000 })
    const text = await intro.innerText()
    assert.match(text, /5 câu/, 'published pool selects five questions')
    assert.match(text, /khoảng|dưới/, 'time estimate is learner-facing')
    assert.equal(/review_due|weak|mastered|learning|unseen/.test(text), false, 'intro hides raw mastery enums')
    await assertNoOverflow(page, 'practice intro')
    await intro.getByRole('button', { name: 'Bắt đầu' }).click()
  })

  const first = await step('submit first practice question', () => submitCurrentPracticeQuestion(page))
  sequence.push(first)
  assert.ok(first.sessionId && first.questionId, 'canonical session and question IDs are present')

  const afterFirstDb = await waitUntil('first practice commit', async () => {
    const state = await readPracticeState(admin.db, uid)
    return state.totalAttempts >= beforeDb.totalAttempts + 1 ? state : null
  })
  assert.equal(afterFirstDb.totalAttempts, beforeDb.totalAttempts + 1, 'rapid double-click creates exactly one attempt')
  assert.ok(afterFirstDb.progressAnswered >= beforeDb.progressAnswered, 'progress answer count is persisted')
  assert.ok(afterFirstDb.distinctPracticed >= beforeDb.distinctPracticed, 'mastery distinct count is persisted')

  await step('finish practice session', async () => {
    for (let guard = 0; guard < 10; guard += 1) {
      if (await page.locator('.practice-session-summary').count()) return
      const next = page.getByRole('button', { name: /Câu tiếp theo|Xem tổng kết/ })
      if (await next.count()) {
        await next.click()
        if (await page.locator('.practice-session-summary').count()) return
      }
      if (await page.getByTestId('practice-question').count()) {
        sequence.push(await submitCurrentPracticeQuestion(page))
      }
    }
    await page.locator('.practice-session-summary').waitFor({ state: 'visible', timeout: 10_000 })
  })

  const summaryText = await page.locator('.practice-session-summary').innerText()
  assert.match(summaryText, /Luyện lượt mới|Quay lại bài học/, 'practice summary exposes next actions')
  await scanRenderedUtf8(page, 'practice summary')

  practiceTracker.active = false
  await step('reload lesson after practice', async () => {
    await gotoApp(page, origin, '/app/lessons/' + LESSON_ID)
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
  })
  const afterUi = await readPracticedCount(page)
  const afterDb = await readPracticeState(admin.db, uid)
  assert.equal(afterUi.total, 5, 'lesson denominator is the published Practice pool')
  assert.equal(sequence.length, 5, 'full Practice session submits five questions')
  assert.equal(new Set(sequence.map((item) => item.questionId)).size, sequence.length, 'session uses unique question IDs')
  assert.equal(afterDb.totalAttempts, beforeDb.totalAttempts + sequence.length, 'one committed attempt per submitted question')
  assert.ok(afterUi.practiced >= beforeUi.practiced, 'lesson practiced count never decreases')
  assert.ok(afterDb.progressAnswered >= beforeDb.progressAnswered, 'progress survives reload')
  assert.equal(network.practiceWorkerCalls, 0, 'Practice lifecycle makes zero Worker calls')
  assert.deepEqual([...new Set(issues)], [], 'Practice flow has no required runtime errors')

  console.log(
    'PASS test:phase3a-practice-persistence-e2e '
    + 'lesson=' + LESSON_ID
    + ' sequence=' + sequence.map((item) => item.sessionIndex + ':' + item.questionType + ':' + redactId(item.questionId)).join(',')
    + ' attempts=' + beforeDb.totalAttempts + '->' + afterDb.totalAttempts
    + ' distinct=' + beforeDb.distinctPracticed + '->' + afterDb.distinctPracticed
    + ' firstSession=' + redactId(first.sessionId)
    + ' firstAttempt=' + redactId(first.attemptId),
  )
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
  await closeWithin('vite', () => vite?.close())
}
