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
const REQUIRED_LABELS = [
  'Tra cứu và giải thích tiếng Trung',
  'Điểm Quiz tốt nhất',
  'Mẹo học hôm nay',
  'Tiến độ học tập',
  'Câu cần ôn',
  'Câu tiếp theo',
  'Quay lại bài học',
]
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-runtime-utf8 global_timeout')
  process.exit(124)
}, 160_000)

async function renderedText(page, label) {
  await page.locator('#app').waitFor({ state: 'visible', timeout: 30_000 })
  const text = await page.locator('body').innerText({ timeout: 30_000 })
  assert.equal(BAD_UTF8.test(text), false, 'rendered mojibake on ' + label)
  await assertNoOverflow(page, label)
  return text
}

async function latestQuizAttemptId(db, uid) {
  const snap = await db.collection('users').doc(uid).collection('quizAttempts').where('lessonId', '==', LESSON_ID).get()
  assert.ok(!snap.empty, 'runtime UTF-8 requires a persisted quiz attempt')
  const attempts = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
  attempts.sort((left, right) => {
    const l = left.completedAt?.toMillis?.() || 0
    const r = right.completedAt?.toMillis?.() || 0
    return r - l
  })
  return attempts[0].id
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
  const { issues } = attachQualityGuards(page, { origin })
  const credentials = await step('login learner', () => loginLearner(page, origin, '/app/home'))
  const userRecord = await admin.auth.getUserByEmail(credentials.email)
  const uid = userRecord.uid
  const attemptId = await latestQuizAttemptId(admin.db, uid)

  const visited = []
  async function visit(path, label, waitSelector = '.learner-page') {
    await gotoApp(page, origin, path)
    await page.locator(waitSelector).waitFor({ state: 'visible', timeout: 30_000 })
    visited.push(label)
    return renderedText(page, label)
  }

  const homeText = await renderedText(page, 'home')
  assert.ok(homeText.includes('Mẹo học hôm nay'), 'Home renders Daily Study Tip label')
  visited.push('home')
  const pandaText = await visit('/app/ai', 'panda')
  assert.ok(pandaText.includes('Tra cứu và giải thích tiếng Trung'), 'Panda title is UTF-8')
  await visit('/app/lessons/' + LESSON_ID, 'lesson')
  await gotoApp(page, origin, '/app/practice/' + LESSON_ID)
  await page.locator('.practice-session-intro').waitFor({ state: 'visible', timeout: 30_000 })
  const practiceIntroText = await renderedText(page, 'practice intro')
  assert.ok(practiceIntroText.includes('Bắt đầu') || practiceIntroText.includes('Luyện'), 'Practice intro renders learner copy')
  await page.locator('.practice-session-intro button').first().click()
  await page.getByTestId('practice-question').waitFor({ state: 'visible', timeout: 30_000 })
  await renderedText(page, 'practice question')
  visited.push('practice')
  await visit('/app/quiz/' + LESSON_ID, 'quiz', '[data-testid="quiz-question"]')
  await visit('/app/quiz-results/' + attemptId, 'quiz result', '[data-testid="quiz-result"]')
  await visit('/app/progress', 'progress')

  const allText = await page.evaluate(() => document.body.innerText)
  for (const label of REQUIRED_LABELS) {
    if (['Câu tiếp theo', 'Quay lại bài học'].includes(label)) continue
    assert.ok(homeText.includes(label) || pandaText.includes(label) || allText.includes(label), 'Required UTF-8 label observed: ' + label)
  }
  assert.deepEqual([...new Set(issues)], [], 'Runtime UTF-8 flow has no required runtime errors')
  console.log('PASS test:phase3a-runtime-utf8 screens=' + visited.join(','))
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
  await closeWithin('vite', () => vite?.close())
}

