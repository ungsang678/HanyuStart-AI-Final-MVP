import assert from 'node:assert/strict'

import {
  LESSON_ID,
  answerCurrentPracticeQuestion,
  answerCurrentQuizQuestion,
  assertNoOverflow,
  attachQualityGuards,
  closeWithin,
  formatPracticeDiagnostic,
  formatQuizDiagnostic,
  gotoApp,
  loginLearner,
  openBrowser,
  readPracticeQuestionState,
  readQuizQuestionState,
  scanRenderedUtf8,
  step,
} from './phase3a-browser-helpers.mjs'

const origin = String(process.argv[2] || process.env.PHASE3A_PREVIEW_URL || '').replace(/\/$/, '')
assert.match(origin, /^https:\/\/hanyustart-ai--phase3a-[a-z0-9]+\.web\.app$/, 'exact Phase 3A preview URL is required')

const GLOBAL_TIMEOUT_MS = 300_000
const timer = setTimeout(() => {
  console.error('FAIL test:phase3a-preview global_timeout')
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

async function waitForPracticeTerminal(page, beforeState) {
  let retriedPersistence = false
  await waitUntil('practice state transition', async () => {
    const state = await readPracticeQuestionState(page)
    return state.submitState !== beforeState.submitState
      || state.persistenceState !== beforeState.persistenceState
      || state.feedbackVisible
      || null
  }, 10_000, 100)

  return waitUntil('practice terminal persistence', async () => {
    const state = await readPracticeQuestionState(page)
    if (state.submitState === 'persistence_error') {
      if (!retriedPersistence) {
        retriedPersistence = true
        const retry = page.getByTestId('practice-feedback').locator('button').first()
        if (await retry.count()) {
          await retry.click()
          return null
        }
      }
      throw new Error(formatPracticeDiagnostic(state, 'practice persistence error'))
    }
    if ((state.persistenceState === 'persisted' || state.submitState === 'feedback') && state.feedbackVisible) return state
    return null
  }, 30_000, 150)
}

async function submitPracticeQuestion(page) {
  const before = await readPracticeQuestionState(page)
  await answerCurrentPracticeQuestion(page)
  const ready = await readPracticeQuestionState(page)
  assert.equal(ready.submitDisabled, false, formatPracticeDiagnostic(ready, 'practice submit not enabled'))
  const submit = page.getByTestId('practice-submit')
  await submit.click()
  await submit.click({ timeout: 500 }).catch(() => {})
  const terminal = await waitForPracticeTerminal(page, before)
  assert.equal(terminal.submitState, 'feedback', formatPracticeDiagnostic(terminal, 'practice expected feedback'))
  assert.equal(terminal.persistenceState, 'persisted', formatPracticeDiagnostic(terminal, 'practice expected persisted'))
  return {
    attemptId: terminal.attemptId,
    questionId: terminal.questionId,
    questionType: terminal.questionType,
    sessionIndex: terminal.sessionIndex,
  }
}

async function completePracticeSession(page) {
  await gotoApp(page, origin, '/app/practice/' + LESSON_ID)
  const intro = page.locator('.practice-session-intro')
  await intro.waitFor({ state: 'visible', timeout: 30_000 })
  const introText = await intro.innerText()
  assert.equal(/review_due|weak|mastered|learning|unseen/.test(introText), false, 'practice intro hides raw mastery enums')
  await assertNoOverflow(page, 'preview practice intro')
  await scanRenderedUtf8(page, 'preview practice intro')
  await intro.locator('button').first().click()

  const sequence = []
  for (let guard = 0; guard < 12; guard += 1) {
    if (await page.locator('.practice-session-summary').count()) break
    await page.getByTestId('practice-question').waitFor({ state: 'visible', timeout: 30_000 })
    sequence.push(await submitPracticeQuestion(page))
    const next = page.locator('.practice-card .practice-actions button').first()
    if (await next.count()) await next.click()
    if (await page.locator('.practice-session-summary').count()) break
  }

  await page.locator('.practice-session-summary').waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(sequence.length, 5, 'full preview Practice session submits five questions')
  assert.equal(new Set(sequence.map((item) => item.questionId)).size, sequence.length, 'Practice session uses distinct questions')
  await scanRenderedUtf8(page, 'preview practice summary')
  await assertNoOverflow(page, 'preview practice summary')
  return sequence
}

async function waitForQuizAdvance(page, beforeState) {
  return waitUntil('quiz advances from question ' + beforeState.questionIndex, async () => {
    if (await page.getByTestId('quiz-confirmation').count()) return { confirming: true }
    if (!await page.getByTestId('quiz-question').count()) return null
    const next = await readQuizQuestionState(page)
    return next.questionIndex !== beforeState.questionIndex || next.questionId !== beforeState.questionId ? next : null
  }, 10_000, 100)
}

async function readQuizResultStats(page) {
  const result = page.getByTestId('quiz-result')
  await result.waitFor({ state: 'visible', timeout: 30_000 })
  const attemptId = await result.getAttribute('data-attempt-id')
  const scoreText = await result.locator('h1').innerText()
  const statTexts = await result.locator('.quiz-result-summary__stats span').allInnerTexts()
  const score = Number(scoreText.match(/\d+/)?.[0] || 0)
  const bestText = statTexts[3] || statTexts.find((text) => /best|t.t|nh.t|tốt|nhất/i.test(text)) || ''
  const bestScore = Number(bestText.match(/\d+/)?.[0] || score)
  assert.ok(attemptId?.startsWith('quiz__'), 'quiz result exposes deterministic attempt ID')
  return { attemptId, score, bestScore }
}

async function completeQuiz(page, strategy = 'first') {
  await gotoApp(page, origin, '/app/quiz/' + LESSON_ID)
  await page.getByTestId('quiz-question').waitFor({ state: 'visible', timeout: 30_000 })
  const sequence = []
  for (let guard = 0; guard < 20; guard += 1) {
    if (await page.getByTestId('quiz-confirmation').count()) break
    const ready = await answerCurrentQuizQuestion(page, { strategy })
    sequence.push({ id: ready.questionId, type: ready.questionType, index: ready.questionIndex })
    assert.equal(ready.submitDisabled, false, formatQuizDiagnostic(ready, 'quiz submit not enabled'))
    await page.getByTestId('quiz-submit').click()
    await waitForQuizAdvance(page, ready)
  }
  const confirmation = page.getByTestId('quiz-confirmation')
  await confirmation.waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(await confirmation.getAttribute('data-submit-state'), 'confirming', 'quiz confirmation exposes confirming state')
  const confirmSubmit = page.getByTestId('quiz-confirm-submit')
  await confirmSubmit.click()
  await confirmSubmit.click({ timeout: 500 }).catch(() => {})
  await page.waitForURL(/\/app\/quiz-results\//, { timeout: 30_000 })
  const stats = await readQuizResultStats(page)
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
  const reloaded = await readQuizResultStats(page)
  assert.equal(reloaded.attemptId, stats.attemptId, 'quiz result reload reads persisted attempt')
  await scanRenderedUtf8(page, 'preview quiz result')
  await assertNoOverflow(page, 'preview quiz result')
  return { ...stats, sequence }
}

async function runPandaFlow(page, calls) {
  await gotoApp(page, origin, '/app/ai')
  await page.locator('#panda-lookup-input').waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(await page.locator('[role="tab"]').count(), 0, 'Panda page has no mode switch tabs')
  assert.equal(await page.locator('.panda-practice').count(), 0, 'Panda Practice panel is not active')
  await scanRenderedUtf8(page, 'preview Panda initial')
  await assertNoOverflow(page, 'preview Panda initial')

  const input = page.locator('#panda-lookup-input')
  const submit = page.locator('.panda-lookup__field button[type="submit"]')
  const beforeTrusted = calls.vocabulary
  await input.fill('tr\u00e0')
  await submit.click()
  await page.locator('.panda-result-card, .panda-empty-state').first().waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(calls.vocabulary, beforeTrusted, 'trusted Panda lookup does not call Worker vocabulary')

  await input.fill('d\u1ecbch t\u00f4i th\u00edch u\u1ed1ng tr\u00e0')
  await submit.click()
  await page.locator('.panda-result-card, .panda-empty-state').first().waitFor({ state: 'visible', timeout: 30_000 })
  assert.equal(calls.translate, 0, 'Panda beginner translation does not call a Worker translate endpoint')

  const beforeMiss = calls.vocabulary
  await input.fill('tr\u1eddi m\u01b0a')
  await submit.click()
  await submit.click({ timeout: 500 }).catch(() => {})
  await page.locator('.panda-result-card, .panda-empty-state').first().waitFor({ state: 'visible', timeout: 45_000 })
  assert.ok(calls.vocabulary - beforeMiss <= 1, 'eligible Panda fallback uses at most one vocabulary request')
  assert.equal(calls.explain, 0, 'Phase 3A Preview does not call /explain')
  await scanRenderedUtf8(page, 'preview Panda result')
  await assertNoOverflow(page, 'preview Panda result')
}

let browser = null
let context = null
try {
  const opened = await openBrowser({ width: 390, height: 844 })
  browser = opened.browser
  context = opened.context
  const page = opened.page
  const practiceTracker = { active: false }
  const { issues, network } = attachQualityGuards(page, { origin, practiceTracker, disallowLocalhost: true })
  const calls = { health: 0, studyTip: 0, vocabulary: 0, translate: 0, explain: 0 }

  page.on('request', (request) => {
    const url = request.url()
    if (!url.includes('hanyu-panda-ai-proxy.hanyustart.workers.dev')) return
    const path = new URL(url).pathname
    if (path === '/health') calls.health += 1
    if (path === '/study-tip' && request.method() === 'POST') calls.studyTip += 1
    if (path === '/vocabulary' && request.method() === 'POST') calls.vocabulary += 1
    if (path === '/translate') calls.translate += 1
    if (path === '/explain') calls.explain += 1
  })

  await step('login learner', () => loginLearner(page, origin, '/app/home'))

  await step('home and daily tip', async () => {
    await page.locator('.user-home-view').waitFor({ state: 'visible', timeout: 30_000 })
    await page.locator('.daily-study-tip__card').waitFor({ state: 'visible', timeout: 30_000 })
    const factsHash = await page.locator('.daily-study-tip').getAttribute('data-facts-hash')
    assert.ok(factsHash, 'Daily Study Tip exposes deterministic facts hash')
    const studyTipCalls = calls.studyTip
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.locator('.daily-study-tip__card').waitFor({ state: 'visible', timeout: 30_000 })
    assert.equal(calls.studyTip, studyTipCalls, 'Daily Study Tip cache prevents duplicate Worker call on reload')
    await scanRenderedUtf8(page, 'preview home')
    await assertNoOverflow(page, 'preview home')
  })

  await step('Panda lookup-only runtime', () => runPandaFlow(page, calls))

  await step('lesson click-through', async () => {
    await gotoApp(page, origin, '/app/lessons/' + LESSON_ID)
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
    assert.ok(await page.locator('.lesson-section-nav a').count() >= 4, 'lesson section navigation is present')
    for (const section of ['#lesson-vocabulary', '#lesson-patterns', '#lesson-practice', '#lesson-quiz']) {
      if (await page.locator(`a[href="${section}"]`).count()) {
        await page.locator(`a[href="${section}"]`).click()
        await page.locator(section).scrollIntoViewIfNeeded()
      }
    }
    await scanRenderedUtf8(page, 'preview lesson')
    await assertNoOverflow(page, 'preview lesson')
  })

  practiceTracker.active = true
  const practiceSequence = await step('full Practice session', () => completePracticeSession(page))
  practiceTracker.active = false
  assert.equal(network.practiceWorkerCalls, 0, 'Practice lifecycle makes zero Worker calls')

  await step('lesson reload after Practice', async () => {
    await gotoApp(page, origin, '/app/lessons/' + LESSON_ID)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 })
    await page.locator('.lesson-detail-hero').waitFor({ state: 'visible', timeout: 30_000 })
    await scanRenderedUtf8(page, 'preview lesson after Practice')
    await assertNoOverflow(page, 'preview lesson after Practice')
  })

  const firstQuiz = await step('first Quiz attempt', () => completeQuiz(page, 'first'))
  const secondQuiz = await step('second lower Quiz attempt', () => completeQuiz(page, 'last'))
  assert.notEqual(secondQuiz.attemptId, firstQuiz.attemptId, 'second Quiz uses a new attempt identity')
  assert.ok(secondQuiz.score <= firstQuiz.score, 'second Quiz strategy is same/lower score')
  assert.ok(secondQuiz.bestScore >= firstQuiz.bestScore, 'bestScore is monotonic in Quiz Result UI')

  await step('Home and Progress after activity', async () => {
    await gotoApp(page, origin, '/app/home')
    await page.locator('.user-home-view').waitFor({ state: 'visible', timeout: 30_000 })
    await page.locator('.daily-study-tip__card').waitFor({ state: 'visible', timeout: 30_000 })
    const homeText = await scanRenderedUtf8(page, 'preview home after activity')
    assert.ok(homeText.includes(String(secondQuiz.bestScore)), 'Home reflects persisted best score')
    await assertNoOverflow(page, 'preview home after activity')

    await gotoApp(page, origin, '/app/progress')
    await page.locator('.progress-view').waitFor({ state: 'visible', timeout: 30_000 })
    await Promise.race([
      page.locator('.weekly-chart').waitFor({ state: 'visible', timeout: 30_000 }),
      page.locator('.error-state').waitFor({ state: 'visible', timeout: 30_000 }),
    ])
    const progressText = await waitUntil('Progress reflects Quiz score data', async () => {
      const text = await scanRenderedUtf8(page, 'preview progress after activity')
      return text.includes(String(secondQuiz.bestScore)) || text.includes(String(secondQuiz.score)) ? text : null
    }, 30_000, 500)
    assert.ok(progressText, 'Progress reflects Quiz score data')
    await assertNoOverflow(page, 'preview progress after activity')
  })

  assert.equal(calls.explain, 0, 'Phase 3A does not call /explain')
  assert.equal(network.localhost, 0, 'Preview makes no localhost requests')
  assert.equal(network.firestore403, 0, 'Preview required flow has no Firestore 403')
  assert.equal(network.asset404, 0, 'Preview has no asset 404')
  assert.deepEqual([...new Set(issues)], [], 'Preview has no required-flow runtime errors')

  console.log(
    'PASS test:phase3a-preview '
    + origin
    + ' practiceQuestions=' + practiceSequence.length
    + ' quizScores=' + firstQuiz.score + ',' + secondQuiz.score
    + ' bestScore=' + firstQuiz.bestScore + '->' + secondQuiz.bestScore
    + ' workerCalls=' + JSON.stringify(calls),
  )
} finally {
  clearTimeout(timer)
  await closeWithin('context', () => context?.close())
  await closeWithin('browser', () => browser?.close())
}
