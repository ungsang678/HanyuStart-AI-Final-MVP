import assert from 'node:assert/strict'

import { initializeFirebaseAdmin } from './firebase-admin-init.mjs'
import {
  LESSON_ID,
  answerCurrentQuizQuestion,
  assertNoOverflow,
  attachQualityGuards,
  closeWithin,
  formatQuizDiagnostic,
  gotoApp,
  loginLearner,
  openBrowser,
  readQuizQuestionState,
  scanRenderedUtf8,
  startVite,
  step,
} from './phase3a-browser-helpers.mjs'

const PORT = 5182
const GLOBAL_TIMEOUT_MS = 180_000
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-quiz-persistence-e2e global_timeout')
  process.exit(124)
}, GLOBAL_TIMEOUT_MS)

function redactId(value = '') {
  const text = String(value || '')
  if (text.length <= 8) return '[redacted]'
  return text.slice(0, 6) + '…' + text.slice(-4)
}

async function waitUntil(name, fn, timeoutMs = 30_000, intervalMs = 300) {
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

async function readQuizState(db, uid) {
  const userRef = db.collection('users').doc(uid)
  const [attemptsSnapshot, progressSnapshot] = await Promise.all([
    userRef.collection('quizAttempts').where('lessonId', '==', LESSON_ID).get(),
    userRef.collection('progress').doc(LESSON_ID).get(),
  ])
  const attempts = attemptsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
  const progress = progressSnapshot.exists ? progressSnapshot.data() : {}
  return {
    totalAttempts: attemptsSnapshot.size,
    attempts,
    bestScore: Number(progress.bestScore || 0),
    lastScore: progress.lastScore == null ? null : Number(progress.lastScore),
    quizAttemptCount: Number(progress.quizAttemptCount || 0),
    lastQuizAttemptId: progress.lastQuizAttemptId || null,
  }
}

async function readAttempt(db, uid, attemptId) {
  const snap = await db.collection('users').doc(uid).collection('quizAttempts').doc(attemptId).get()
  assert.ok(snap.exists, 'persisted quiz attempt exists: ' + redactId(attemptId))
  return { id: snap.id, ...snap.data() }
}

async function waitForQuizAdvance(page, beforeState) {
  return waitUntil('quiz advance from question ' + beforeState.questionIndex, async () => {
    if (await page.getByTestId('quiz-confirmation').count()) return { confirming: true }
    if (!await page.getByTestId('quiz-question').count()) return null
    const next = await readQuizQuestionState(page)
    if (next.questionIndex !== beforeState.questionIndex || next.questionId !== beforeState.questionId) return next
    return null
  }, 10_000, 100)
}

async function completeQuiz(page, strategy) {
  await gotoApp(page, page.__origin, '/app/quiz/' + LESSON_ID)
  await page.getByTestId('quiz-question').waitFor({ state: 'visible', timeout: 30_000 })
  await assertNoOverflow(page, 'quiz question')
  const sequence = []

  for (let guard = 0; guard < 20; guard += 1) {
    if (await page.getByTestId('quiz-confirmation').count()) break
    const ready = await answerCurrentQuizQuestion(page, { strategy })
    sequence.push({
      id: ready.questionId,
      type: ready.questionType,
      index: ready.questionIndex,
    })
    assert.equal(ready.submitDisabled, false, formatQuizDiagnostic(ready, 'quiz submit did not become enabled'))
    await page.getByTestId('quiz-submit').click()
    await waitForQuizAdvance(page, ready)
  }

  const confirmation = page.getByTestId('quiz-confirmation')
  await confirmation.waitFor({ state: 'visible', timeout: 15_000 })
  const confirmState = await confirmation.getAttribute('data-submit-state')
  assert.equal(confirmState, 'confirming', 'quiz confirmation exposes stable confirming state')
  const confirmSubmit = page.getByTestId('quiz-confirm-submit')
  await confirmSubmit.click()
  await confirmSubmit.click({ timeout: 500 }).catch(() => {})
  await page.waitForURL(/\/app\/quiz-results\//, { timeout: 30_000 })
  const resultCard = page.getByTestId('quiz-result')
  await resultCard.waitFor({ state: 'visible', timeout: 30_000 })
  const attemptId = await resultCard.getAttribute('data-attempt-id')
  assert.ok(attemptId?.startsWith('quiz__'), 'result exposes deterministic quiz attempt ID')
  await scanRenderedUtf8(page, 'quiz result')
  return { attemptId, sequence }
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
  page.__origin = origin
  const { issues, network } = attachQualityGuards(page, { origin })

  const credentials = await step('login learner', () => loginLearner(page, origin, '/app/quiz/' + LESSON_ID))
  const userRecord = await admin.auth.getUserByEmail(credentials.email)
  const uid = userRecord.uid

  const before = await readQuizState(admin.db, uid)
  const first = await step('submit high-score quiz once', () => completeQuiz(page, 'first'))
  const firstAttempt = await waitUntil('first quiz attempt persisted', async () => {
    const attempt = await readAttempt(admin.db, uid, first.attemptId)
    const state = await readQuizState(admin.db, uid)
    return state.totalAttempts === before.totalAttempts + 1 ? { attempt, state } : null
  })
  assert.equal(firstAttempt.state.quizAttemptCount, before.quizAttemptCount + 1, 'quizAttemptCount increments once for first submit')
  assert.equal(firstAttempt.state.lastQuizAttemptId, first.attemptId, 'progress points to first submitted quiz attempt')
  assert.ok(firstAttempt.state.bestScore >= before.bestScore, 'bestScore never decreases after first attempt')

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.getByTestId('quiz-result').waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(await page.getByTestId('quiz-result').getAttribute('data-attempt-id'), first.attemptId, 'quiz result reload reads persisted attempt')

  const second = await step('submit lower-score quiz once', () => completeQuiz(page, 'last'))
  const secondAttempt = await waitUntil('second quiz attempt persisted', async () => {
    const attempt = await readAttempt(admin.db, uid, second.attemptId)
    const state = await readQuizState(admin.db, uid)
    return state.totalAttempts === before.totalAttempts + 2 ? { attempt, state } : null
  })
  assert.notEqual(second.attemptId, first.attemptId, 'new quiz run uses a new submission identity')
  assert.equal(secondAttempt.state.quizAttemptCount, before.quizAttemptCount + 2, 'quizAttemptCount increments exactly once per submitted run')
  assert.equal(secondAttempt.state.lastQuizAttemptId, second.attemptId, 'progress points to latest quiz attempt')
  assert.ok(Number(secondAttempt.attempt.score || 0) <= Number(firstAttempt.attempt.score || 0), 'second strategy produces same/lower score for monotonic proof')
  assert.ok(secondAttempt.state.bestScore >= firstAttempt.state.bestScore, 'bestScore is monotonic after lower-score attempt')
  if (Number(secondAttempt.attempt.score || 0) < Number(firstAttempt.state.bestScore || 0)) {
    assert.equal(secondAttempt.state.bestScore, firstAttempt.state.bestScore, 'lower score does not reduce bestScore')
  }

  await gotoApp(page, origin, '/app/progress')
  await page.locator('.learner-page, #app').first().waitFor({ state: 'visible', timeout: 30_000 })
  await scanRenderedUtf8(page, 'progress after quiz')
  assert.equal(network.workerCalls, 0, 'Quiz lifecycle makes zero Worker calls')
  assert.deepEqual([...new Set(issues)], [], 'Quiz flow has no required runtime errors')

  console.log(
    'PASS test:phase3a-quiz-persistence-e2e '
    + 'lesson=' + LESSON_ID
    + ' attempts=' + before.totalAttempts + '->' + secondAttempt.state.totalAttempts
    + ' quizAttemptCount=' + before.quizAttemptCount + '->' + secondAttempt.state.quizAttemptCount
    + ' bestScore=' + before.bestScore + '->' + firstAttempt.state.bestScore + '->' + secondAttempt.state.bestScore
    + ' scores=' + Number(firstAttempt.attempt.score || 0) + ',' + Number(secondAttempt.attempt.score || 0)
    + ' first=' + redactId(first.attemptId)
    + ' second=' + redactId(second.attemptId)
    + ' sequence=' + first.sequence.map((item) => item.index + ':' + item.type + ':' + redactId(item.id)).join(','),
  )
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
  await closeWithin('vite', () => vite?.close())
}
