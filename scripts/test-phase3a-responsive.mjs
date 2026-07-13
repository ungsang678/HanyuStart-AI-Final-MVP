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
} from './phase3a-browser-helpers.mjs'

const PORT = 5184
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]
const BAD_UTF8 = /ChÃ|Ã|Â|�|Luy[?]n|c[?]u|[?]iểm|Nh[?]/
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-responsive global_timeout')
  process.exit(124)
}, 240_000)

async function latestQuizAttemptId(db, uid) {
  const snap = await db.collection('users').doc(uid).collection('quizAttempts').where('lessonId', '==', LESSON_ID).get()
  assert.ok(!snap.empty, 'responsive test requires a persisted quiz attempt')
  const attempts = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
  attempts.sort((left, right) => (right.completedAt?.toMillis?.() || 0) - (left.completedAt?.toMillis?.() || 0))
  return attempts[0].id
}


async function navigateResponsive(page, origin, path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  try {
    await page.locator('#app').waitFor({ state: 'visible', timeout: 30_000 })
  } catch (error) {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.locator('#app').waitFor({ state: 'visible', timeout: 30_000 })
  }
}
async function assertResponsivePage(page, label) {
  await page.locator('#app').waitFor({ state: 'visible', timeout: 30_000 })
  await assertNoOverflow(page, label)
  const text = await page.locator('body').innerText({ timeout: 30_000 })
  assert.equal(BAD_UTF8.test(text), false, 'responsive mojibake on ' + label)
  const viewport = page.viewportSize()
  const blockedControls = await page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll('button:not([disabled]), a[href], input, textarea, select'))
      .filter((node) => {
        const style = getComputedStyle(node)
        const rect = node.getBoundingClientRect()
        return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0
      })
      .slice(0, 40)
    return controls
      .map((node) => {
        const rect = node.getBoundingClientRect()
        let scrollableAncestor = false
        let parent = node.parentElement
        while (parent && parent !== document.body) {
          const style = getComputedStyle(parent)
          if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && parent.scrollWidth > parent.clientWidth + 1) {
            scrollableAncestor = true
            break
          }
          parent = parent.parentElement
        }
        return { text: (node.innerText || node.getAttribute('aria-label') || node.getAttribute('placeholder') || node.tagName).slice(0, 40), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, height: rect.height, scrollableAncestor }
      })
      .filter((rect) => !rect.scrollableAncestor && (rect.right < -1 || rect.left > window.innerWidth + 1 || rect.bottom < -1 || rect.top > document.documentElement.scrollHeight + 1))
  })
  assert.deepEqual(blockedControls, [], 'interactive controls stay reachable on ' + label + ' at ' + viewport.width + 'x' + viewport.height)
}

let vite = null
let browser = null
let context = null
try {
  const admin = initializeFirebaseAdmin()
  const { server, origin } = await startVite(PORT)
  vite = server
  const opened = await openBrowser(VIEWPORTS[0])
  browser = opened.browser
  context = opened.context
  const page = opened.page
  const { issues } = attachQualityGuards(page, { origin })
  const credentials = await loginLearner(page, origin, '/app/home')
  const userRecord = await admin.auth.getUserByEmail(credentials.email)
  const attemptId = await latestQuizAttemptId(admin.db, userRecord.uid)
  const covered = []

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    const suffix = viewport.width + 'x' + viewport.height
    await navigateResponsive(page, origin, '/app/home')
    await page.locator('.user-home-view').waitFor({ state: 'visible', timeout: 30_000 })
    await page.locator('.daily-study-tip').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'home ' + suffix)
    await navigateResponsive(page, origin, '/app/ai')
    await page.locator('.panda-page, .learner-page').first().waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'panda ' + suffix)
    await navigateResponsive(page, origin, '/app/lessons/' + LESSON_ID)
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'lesson ' + suffix)
    await navigateResponsive(page, origin, '/app/practice/' + LESSON_ID)
    await page.locator('.practice-session-intro').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'practice intro ' + suffix)
    await page.locator('.practice-session-intro button').first().click()
    await page.getByTestId('practice-question').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'practice question ' + suffix)
    await navigateResponsive(page, origin, '/app/quiz/' + LESSON_ID)
    await page.getByTestId('quiz-question').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'quiz ' + suffix)
    await navigateResponsive(page, origin, '/app/quiz-results/' + attemptId)
    await page.getByTestId('quiz-result').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'quiz result ' + suffix)
    await navigateResponsive(page, origin, '/app/progress')
    await page.locator('.progress-view').waitFor({ state: 'visible', timeout: 30_000 })
    await assertResponsivePage(page, 'progress ' + suffix)
    covered.push(suffix)
  }
  const requiredIssues = [...new Set(issues)].filter((issue) => !/ERR_INSUFFICIENT_RESOURCES|ERR_ABORTED/.test(issue))
  assert.deepEqual(requiredIssues, [], 'Responsive matrix has no required runtime errors')
  console.log('PASS test:phase3a-responsive viewports=' + covered.join(','))
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
  await closeWithin('vite', () => vite?.close())
}




