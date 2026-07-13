import assert from 'node:assert/strict'

import { initializeFirebaseAdmin } from './firebase-admin-init.mjs'
import {
  LESSON_ID,
  assertNoOverflow,
  attachQualityGuards,
  closeWithin,
  gotoApp,
  loginLearner,
  openBrowser,
  startVite,
  step,
} from './phase3a-browser-helpers.mjs'

const PORT = 5184
const BAD_UTF8 = /ChÃ|Ã|Â|�|Luy[?]n|c[?]u|[?]iểm|Nh[?]/
const GLOBAL_TIMEOUT_MS = 150_000
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-home-progress global_timeout')
  process.exit(124)
}, GLOBAL_TIMEOUT_MS)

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

async function strictRenderedText(page, label) {
  const text = await page.locator('body').innerText({ timeout: 30_000 })
  assert.equal(BAD_UTF8.test(text), false, 'rendered mojibake on ' + label)
  return text
}

async function readUserLearningState(db, uid) {
  const userRef = db.collection('users').doc(uid)
  const [progressSnap, quizSnap, practiceSnap, masterySnap] = await Promise.all([
    userRef.collection('progress').doc(LESSON_ID).get(),
    userRef.collection('quizAttempts').where('lessonId', '==', LESSON_ID).get(),
    userRef.collection('practiceAttempts').where('lessonId', '==', LESSON_ID).get(),
    userRef.collection('practiceMastery').where('lessonId', '==', LESSON_ID).get(),
  ])
  const progress = progressSnap.exists ? progressSnap.data() : {}
  return {
    progressPercent: Number(progress.progressPercent || 0),
    bestScore: Number(progress.bestScore || 0),
    lastScore: progress.lastScore == null ? null : Number(progress.lastScore),
    quizAttemptCount: Number(progress.quizAttemptCount || 0),
    practiceAnsweredCount: Number(progress.practiceAnsweredCount || 0),
    quizAttempts: quizSnap.size,
    practiceAttempts: practiceSnap.size,
    reviewDueCount: masterySnap.docs.filter((doc) => ['weak', 'review_due'].includes(doc.data().masteryStatus)).length,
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
  const { issues, network } = attachQualityGuards(page, { origin })

  const credentials = await step('login learner', () => loginLearner(page, origin, '/app/home'))
  const userRecord = await admin.auth.getUserByEmail(credentials.email)
  const uid = userRecord.uid
  const state = await readUserLearningState(admin.db, uid)
  assert.ok(state.quizAttempts > 0, 'Home/Progress runtime requires persisted quiz attempts from previous gate')
  assert.ok(state.practiceAttempts > 0, 'Home/Progress runtime requires persisted practice attempts from previous gate')

  const homeText = await step('home runtime', async () => {
    await page.locator('.user-home-view').waitFor({ state: 'visible', timeout: 30_000 })
    await waitUntil('daily study tip rendered', async () => await page.locator('.daily-study-tip__card').count())
    await assertNoOverflow(page, 'home')
    const text = await strictRenderedText(page, 'home')
    for (const expected of ['Không gian học tập', 'Tiến độ của bạn', 'Điểm Quiz tốt nhất', 'Mẹo học hôm nay']) {
      assert.ok(text.includes(expected), 'Home renders ' + expected)
    }
    const factsHash = await page.locator('.daily-study-tip').getAttribute('data-facts-hash')
    assert.ok(factsHash, 'Daily Study Tip exposes facts hash')
    return text
  })
  assert.ok(homeText.includes(String(state.bestScore)), 'Home reflects persisted best score')

  const progressText = await step('progress runtime', async () => {
    await gotoApp(page, origin, '/app/progress')
    await page.locator('.progress-view').waitFor({ state: 'visible', timeout: 30_000 })
    await Promise.race([
      page.locator('.weekly-chart').waitFor({ state: 'visible', timeout: 30_000 }),
      page.locator('.error-state').waitFor({ state: 'visible', timeout: 30_000 }),
    ])
    await assertNoOverflow(page, 'progress')
    const text = await strictRenderedText(page, 'progress')
    for (const expected of ['Tiến độ học tập', 'Hoạt động tuần này', 'Lịch sử quiz', 'Nhật ký học tập', 'Câu cần ôn']) {
      assert.ok(text.includes(expected), 'Progress renders ' + expected)
    }
    return text
  })
  assert.ok(progressText.includes('điểm'), 'Progress renders quiz score labels')
  assert.ok(progressText.includes(String(state.bestScore)) || progressText.includes(String(state.lastScore ?? '')), 'Progress reflects persisted quiz score data')

  assert.equal(network.firestore403, 0, 'Home/Progress has no required-flow Firestore 403')
  assert.deepEqual([...new Set(issues)], [], 'Home/Progress flow has no required runtime errors')

  console.log(
    'PASS test:phase3a-home-progress '
    + 'lesson=' + LESSON_ID
    + ' progress=' + state.progressPercent
    + ' bestScore=' + state.bestScore
    + ' lastScore=' + state.lastScore
    + ' quizAttempts=' + state.quizAttempts
    + ' practiceAttempts=' + state.practiceAttempts
    + ' workerCalls=' + network.workerCalls,
  )
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
  await closeWithin('vite', () => vite?.close())
}


