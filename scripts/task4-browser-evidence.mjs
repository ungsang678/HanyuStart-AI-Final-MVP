import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { chromium } from 'playwright'

const DEFAULT_EVIDENCE_DIR = resolve(
  'artifacts',
  'task4-release-evidence',
  '20260714-004100',
)

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function parseLocalEnv(path) {
  if (!existsSync(path)) return {}

  const values = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/u)) {
    const row = line.trim()
    if (!row || row.startsWith('#')) continue
    const separator = row.indexOf('=')
    if (separator < 1) continue

    const key = row.slice(0, separator).trim()
    let value = row.slice(separator + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

export function task4Credentials() {
  const local = parseLocalEnv('.env.seed.local')
  const learner = {
    email: cleanString(process.env.E2E_LEARNER_EMAIL || local.SEED_USER_EMAIL),
    password: cleanString(process.env.E2E_LEARNER_PASSWORD || local.SEED_USER_PASSWORD),
  }
  const admin = {
    email: cleanString(process.env.E2E_ADMIN_EMAIL || local.SEED_ADMIN_EMAIL),
    password: cleanString(process.env.E2E_ADMIN_PASSWORD || local.SEED_ADMIN_PASSWORD),
  }

  assert.ok(
    learner.email && learner.password && admin.email && admin.password,
    'Secure learner/admin E2E credentials are not configured.',
  )
  return { learner, admin }
}

export function resolveEvidenceDir(value = '') {
  const directory = resolve(cleanString(value) || process.env.TASK4_EVIDENCE_DIR || DEFAULT_EVIDENCE_DIR)
  mkdirSync(directory, { recursive: true })
  return directory
}

function redact(value = '') {
  return String(value || '')
    .replace(/Bearer\s+[A-Za-z0-9._~-]+/giu, 'Bearer [REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu, '[PRIVATE_EMAIL]')
    .replace(/([?&](?:token|key|code)=)[^&\s]+/giu, '$1[REDACTED]')
    .slice(0, 1_000)
}

function safeUrl(value = '') {
  try {
    const url = new URL(value)
    return `${url.origin}${url.pathname}`
  } catch {
    return redact(value)
  }
}

export function writeSafeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

export function createEvidenceManifest(directory) {
  const manifestPath = resolve(directory, 'evidence-manifest.json')
  let entries = []
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (Array.isArray(parsed?.entries)) entries = parsed.entries
    } catch {}
  }

  return {
    add(entry) {
      const normalized = {
        filename: cleanString(entry.filename),
        environment: cleanString(entry.environment),
        URL: safeUrl(entry.URL),
        viewport: cleanString(entry.viewport),
        timestamp: entry.timestamp || new Date().toISOString(),
        userRole: cleanString(entry.userRole),
        expectedBehavior: redact(entry.expectedBehavior),
        observedBehavior: redact(entry.observedBehavior),
        requestId: cleanString(entry.requestId).slice(0, 96) || null,
        result: entry.result === 'PASS' ? 'PASS' : 'FAIL',
      }
      entries = entries.filter((current) => current.filename !== normalized.filename)
      entries.push(normalized)
    },
    save() {
      writeSafeJson(manifestPath, {
        generatedAt: new Date().toISOString(),
        entries,
      })
    },
    get entries() {
      return [...entries]
    },
  }
}

export async function openEvidenceBrowser({
  origin,
  viewport = { width: 1440, height: 900 },
} = {}) {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const consoleEntries = []
  const networkEntries = []
  const failures = []
  let vocabularyCalls = 0

  page.setDefaultTimeout(15_000)
  page.setDefaultNavigationTimeout(30_000)

  page.on('pageerror', (error) => {
    failures.push(`pageerror:${redact(error?.message || error)}`)
  })
  page.on('console', (message) => {
    const entry = {
      type: message.type(),
      text: redact(message.text()),
      location: safeUrl(message.location()?.url || ''),
    }
    consoleEntries.push(entry)
    const expectedWorkerHttpNoise = /\/vocabulary$/u.test(entry.location)
      && /Failed to load resource: the server responded with a status/iu.test(entry.text)
    if (
      message.type() === 'error'
      && !expectedWorkerHttpNoise
      && !/recaptcha|content security policy|ERR_ABORTED/iu.test(entry.text)
    ) {
      failures.push(`console:${entry.text}`)
    }
  })
  page.on('request', (request) => {
    const url = request.url()
    if (/\/vocabulary(?:$|[?#])/u.test(url)) vocabularyCalls += 1
    if (
      origin
      && !origin.includes('127.0.0.1')
      && /localhost|127\.0\.0\.1/iu.test(url)
    ) {
      failures.push(`localhost:${safeUrl(url)}`)
    }
  })
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || 'unknown'
    if (!/ERR_ABORTED/iu.test(failure)) {
      failures.push(`requestfailed:${safeUrl(request.url())}:${redact(failure)}`)
    }
  })
  page.on('response', (response) => {
    const request = response.request()
    const url = response.url()
    const requestId = response.headers()['x-request-id'] || null
    networkEntries.push({
      startedDateTime: new Date().toISOString(),
      request: {
        method: request.method(),
        url: safeUrl(url),
      },
      response: {
        status: response.status(),
        requestId: cleanString(requestId).slice(0, 96) || null,
      },
    })

    if (
      response.status() === 404
      && url.startsWith(origin)
      && /\/assets\/|\.(?:js|css)(?:$|[?#])/u.test(url)
    ) {
      failures.push(`asset404:${safeUrl(url)}`)
    }
  })

  return {
    browser,
    context,
    page,
    consoleEntries,
    networkEntries,
    failures,
    get vocabularyCalls() {
      return vocabularyCalls
    },
    async close() {
      await context.close().catch(() => {})
      await browser.close().catch(() => {})
    },
  }
}

export async function login(page, origin, credentials, redirectPath) {
  await page.goto(
    `${origin}/login?redirect=${encodeURIComponent(redirectPath)}`,
    { waitUntil: 'domcontentloaded' },
  )
  await page.locator('#login-email').fill(credentials.email)
  await page.locator('#login-password').fill(credentials.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(
    (url) => url.pathname === redirectPath || url.pathname === '/unauthorized',
    { timeout: 30_000 },
  )
  assert.equal(new URL(page.url()).pathname, redirectPath, `Login must reach ${redirectPath}`)
}

export async function gotoRoute(page, origin, route) {
  await page.goto(`${origin}${route}`, { waitUntil: 'domcontentloaded' })
  await page.locator('#app').waitFor({ state: 'visible' })
}

export async function submitPandaLookup(page, query) {
  const input = page.locator('#panda-lookup-input')
  const submit = page.getByTestId('panda-submit').or(
    page.locator('.panda-lookup__actions button[type="submit"]'),
  ).first()
  await input.fill(query)
  await submit.click()
}

export async function waitForPandaTerminal(page, timeout = 30_000) {
  const terminal = page.locator('.panda-result-card, .panda-result-state').last()
  await terminal.waitFor({ state: 'visible', timeout })
  await page.locator('#panda-lookup-progress').waitFor({ state: 'hidden', timeout }).catch(() => {})
  return terminal
}

export async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  assert.equal(overflow, false, `${label}: horizontal overflow`)
}

export async function blurPrivateEvidence(page) {
  await page.addStyleTag({
    content: `
      [data-private-email],
      a[href^="mailto:"],
      .admin-users-view td:first-child,
      .admin-users__email,
      .admin-user-card__email {
        filter: blur(6px) !important;
        user-select: none !important;
      }
    `,
  })
}

export async function captureEvidence({
  page,
  directory,
  manifest,
  filename,
  environment,
  userRole,
  expectedBehavior,
  observedBehavior,
  requestId = null,
} = {}) {
  await page.screenshot({
    path: resolve(directory, filename),
    fullPage: true,
    animations: 'disabled',
  })
  const viewport = page.viewportSize() || { width: 0, height: 0 }
  manifest.add({
    filename,
    environment,
    URL: page.url(),
    viewport: `${viewport.width}x${viewport.height}`,
    userRole,
    expectedBehavior,
    observedBehavior,
    requestId,
    result: 'PASS',
  })
}

export function saveBrowserDiagnostics({
  directory,
  consoleEntries,
  networkEntries,
} = {}) {
  writeFileSync(
    resolve(directory, '07-preview-browser-console.txt'),
    `${consoleEntries.map((entry) => (
      `${entry.type.toUpperCase()} ${entry.text}${entry.location ? ` @ ${entry.location}` : ''}`
    )).join('\n')}\n`,
    'utf8',
  )
  writeSafeJson(resolve(directory, '08-preview-network-summary.json'), {
    generatedAt: new Date().toISOString(),
    entries: networkEntries,
  })
  writeSafeJson(resolve(directory, '09-preview.har'), {
    log: {
      version: '1.2',
      creator: {
        name: 'HanyuStart Task 4 sanitized browser evidence',
        version: '1',
      },
      entries: networkEntries,
    },
  })
}

export function latestWorkerRequestId(networkEntries = []) {
  return [...networkEntries]
    .reverse()
    .find((entry) => /\/vocabulary$/u.test(entry.request?.url || ''))
    ?.response?.requestId
    || null
}

export function assertNoUnexpectedBrowserFailures(failures = []) {
  assert.deepEqual([...new Set(failures)], [], 'Browser/runtime failures must be empty')
}
