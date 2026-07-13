import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const origin = String(process.argv[2] || '').replace(/\/$/, '')
assert.ok(/^https:\/\/hanyustart-ai(?:\.web\.app|\.firebaseapp\.com)$/.test(origin), 'Use a Firebase live origin.')

function readEnv(path) {
  const values = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const index = line.indexOf('=')
    if (index > 0) values[line.slice(0, index).trim()] = line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '')
  }
  return values
}

const seed = readEnv('.env.seed.local')
assert.ok(seed.SEED_USER_EMAIL && seed.SEED_USER_PASSWORD, 'Learner smoke credentials are configured.')
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await context.newPage()
let practiceWrites = 0
let practiceReads = 0
const failures = []
page.on('request', (request) => {
  if (!request.url().includes('firestore.googleapis.com')) return
  const body = request.postData() || ''
  if (body.includes('practiceAttempts') || body.includes('practiceMastery')) {
    if (/Commit|Write/.test(request.url()) || body.includes('writes')) practiceWrites += 1
    else practiceReads += 1
  }
})
page.on('response', (response) => {
  if (response.url().includes('firestore.googleapis.com') && response.status() >= 400) failures.push(response.status())
})

try {
  await page.goto(origin + '/login?redirect=%2Fapp%2Fai', { waitUntil: 'networkidle', timeout: 30000 })
  await page.locator('#login-email').fill(seed.SEED_USER_EMAIL)
  await page.locator('#login-password').fill(seed.SEED_USER_PASSWORD)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(/\/app\/ai/, { timeout: 30000 })
  await page.locator('#panda-mode-practice').click()
  await page.locator('#panda-panel-practice').waitFor({ state: 'visible', timeout: 15000 })
  const goal = page.locator('.panda-practice__goal:not([disabled])').first()
  await goal.waitFor({ state: 'visible', timeout: 15000 })
  await goal.click()
  const option = page.locator('.panda-practice__options button').first()
  await option.waitFor({ state: 'visible', timeout: 15000 })
  await option.click()
  await page.locator('.panda-practice__actions button').first().click()
  await page.locator('.panda-practice__feedback').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(1000)
  assert.ok(practiceWrites > 0, 'practice submit writes immutable attempt/mastery through Firestore')
  assert.deepEqual(failures, [], 'practice persistence has no Firestore 4xx')
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.locator('#panda-mode-practice').waitFor({ state: 'visible', timeout: 30000 })
  await page.locator('#panda-mode-practice').click()
  await page.locator('#panda-panel-practice').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(500)
  assert.ok(practiceReads > 0, 'practice reload reads persisted attempt/mastery history')
  console.log('PASS test:panda-practice-runtime-persistence: ' + origin)
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
}
