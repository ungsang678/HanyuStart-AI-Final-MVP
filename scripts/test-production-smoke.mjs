import assert from 'node:assert/strict'
import { resolve } from 'node:path'

import {
  assertNoHorizontalOverflow,
  assertNoUnexpectedBrowserFailures,
  blurPrivateEvidence,
  captureEvidence,
  createEvidenceManifest,
  gotoRoute,
  latestWorkerRequestId,
  login,
  openEvidenceBrowser,
  resolveEvidenceDir,
  submitPandaLookup,
  task4Credentials,
  waitForPandaTerminal,
  writeSafeJson,
} from './task4-browser-evidence.mjs'

const origin = String(
  process.argv[2]
  || process.env.TASK4_PRODUCTION_URL
  || 'https://hanyustart-ai.web.app',
).replace(/\/$/u, '')
assert.ok(
  ['https://hanyustart-ai.web.app', 'https://hanyustart-ai.firebaseapp.com'].includes(origin),
  'Production smoke accepts only an exact HanyuStart production origin.',
)

const workerOrigin = String(
  process.env.TASK4_WORKER_URL
  || 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev',
).replace(/\/$/u, '')
const evidenceDir = resolveEvidenceDir(process.argv[3])
const credentials = task4Credentials()
const manifest = createEvidenceManifest(evidenceDir)
const diagnostics = { failures: [], networkEntries: [], consoleEntries: [] }

async function probeWorkerSecurity() {
  const health = await fetch(`${workerOrigin}/health`, {
    headers: { Origin: origin },
  })
  assert.equal(health.status, 200, 'Production Worker health probe')
  assert.equal(
    health.headers.get('access-control-allow-origin'),
    origin,
    'Production health CORS reflects the exact allowed origin',
  )

  const unauthorized = await fetch(`${workerOrigin}/vocabulary`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      'X-Request-ID': 'production_smoke_unauthorized',
    },
    body: '{}',
  })
  assert.equal(unauthorized.status, 401, 'Protected Worker request without token returns 401')
  assert.match(
    unauthorized.headers.get('www-authenticate') || '',
    /^Bearer/u,
    '401 includes WWW-Authenticate: Bearer',
  )

  const invalidOrigin = await fetch(`${workerOrigin}/vocabulary`, {
    method: 'POST',
    headers: {
      Origin: 'https://invalid.example',
      'Content-Type': 'application/json',
      Authorization: 'Bearer invalid',
      'X-Request-ID': 'production_smoke_cors',
    },
    body: '{}',
  })
  assert.equal(invalidOrigin.status, 403, 'Invalid Origin is rejected before authentication/model work')

  return {
    healthStatus: health.status,
    unauthorizedStatus: unauthorized.status,
    invalidOriginStatus: invalidOrigin.status,
  }
}

async function verifyTrusted(runtime, query, expected) {
  const before = runtime.vocabularyCalls
  await submitPandaLookup(runtime.page, query)
  const terminal = await waitForPandaTerminal(runtime.page)
  await terminal.filter({ hasText: expected }).waitFor({ state: 'visible' })
  assert.equal(runtime.vocabularyCalls, before, `${query}: trusted production lookup makes zero Worker calls`)
}

async function learnerSmoke() {
  const runtime = await openEvidenceBrowser({
    origin,
    viewport: { width: 390, height: 844 },
  })

  try {
    await login(runtime.page, origin, credentials.learner, '/app/ai')
    await blurPrivateEvidence(runtime.page)
    await verifyTrusted(runtime, 'dâu tây', '草莓')

    const beforeClarify = runtime.vocabularyCalls
    await submitPandaLookup(runtime.page, 'dau tay')
    const clarify = await waitForPandaTerminal(runtime.page)
    await clarify.filter({ hasText: 'dâu tây' }).waitFor({ state: 'visible' })
    await clarify.filter({ hasText: 'đau tay' }).waitFor({ state: 'visible' })
    assert.equal(runtime.vocabularyCalls, beforeClarify, 'Production ambiguity makes zero Worker calls')

    const beforeExternal = runtime.vocabularyCalls
    await submitPandaLookup(runtime.page, 'thú mỏ vịt')
    const external = await waitForPandaTerminal(runtime.page, 45_000)
    assert.equal(
      runtime.vocabularyCalls - beforeExternal,
      1,
      'Production smoke executes one authenticated trusted-miss Worker request',
    )
    assert.doesNotMatch(
      await external.innerText(),
      /system prompt|authorization|bearer\s+/iu,
      'Production learner result contains no prompt/token leak',
    )
    await assertNoHorizontalOverflow(runtime.page, 'Production learner mobile')
    await captureEvidence({
      page: runtime.page,
      directory: evidenceDir,
      manifest,
      filename: '13-production-learner-smoke.png',
      environment: 'production',
      userRole: 'learner',
      expectedBehavior: 'Trusted lookup, ambiguity and one authenticated trusted-miss remain safe on production mobile.',
      observedBehavior: 'Trusted calls=0; ambiguity calls=0; trusted-miss Worker calls=1; no overflow.',
      requestId: latestWorkerRequestId(runtime.networkEntries),
    })
  } finally {
    diagnostics.failures.push(...runtime.failures)
    diagnostics.networkEntries.push(...runtime.networkEntries)
    diagnostics.consoleEntries.push(...runtime.consoleEntries)
    await runtime.close()
  }
}

async function adminSmoke() {
  const runtime = await openEvidenceBrowser({
    origin,
    viewport: { width: 1440, height: 900 },
  })

  try {
    await login(runtime.page, origin, credentials.admin, '/admin/users')
    await runtime.page.getByTestId('admin-users-view').or(
      runtime.page.locator('.admin-users-view'),
    ).first().waitFor({ state: 'visible' })

    await gotoRoute(runtime.page, origin, '/admin/ai-drafts')
    await runtime.page.getByTestId('admin-drafts-view').or(
      runtime.page.locator('.admin-ai-drafts-review'),
    ).first().waitFor({ state: 'visible' })

    await gotoRoute(runtime.page, origin, '/admin/ai-usage')
    const monitoring = runtime.page.getByTestId('admin-monitoring-view').or(
      runtime.page.locator('.admin-ai-usage-view'),
    ).first()
    await monitoring.waitFor({ state: 'visible' })
    const environmentFilter = runtime.page.getByTestId('monitoring-environment-filter')
    assert.ok(await environmentFilter.count(), 'Production Monitoring has an environment selector')
    await environmentFilter.selectOption('production')
    await runtime.page.waitForTimeout(500)
    assert.equal(
      await runtime.page.getByTestId('monitoring-error').count() > 0
        && await runtime.page.locator('[data-testid="monitoring-kpis"]').count() > 0,
      false,
      'Production Monitoring does not show misleading zero KPIs on query failure',
    )
    await blurPrivateEvidence(runtime.page)
    await captureEvidence({
      page: runtime.page,
      directory: evidenceDir,
      manifest,
      filename: '14-production-admin-monitoring.png',
      environment: 'production',
      userRole: 'admin',
      expectedBehavior: 'Admin Users, Drafts and Production Monitoring load with truthful environment state.',
      observedBehavior: 'All three admin routes loaded; Production filter selected; private emails blurred.',
    })
  } finally {
    diagnostics.failures.push(...runtime.failures)
    diagnostics.networkEntries.push(...runtime.networkEntries)
    diagnostics.consoleEntries.push(...runtime.consoleEntries)
    await runtime.close()
  }
}

let passed = false
let probes = null
try {
  probes = await probeWorkerSecurity()
  await learnerSmoke()
  await adminSmoke()
  assertNoUnexpectedBrowserFailures(diagnostics.failures)
  passed = true
  console.log(`PASS test:production-smoke ${origin}`)
} finally {
  manifest.save()
  writeSafeJson(resolve(evidenceDir, 'production-smoke-result.json'), {
    generatedAt: new Date().toISOString(),
    origin,
    workerOrigin,
    passed,
    probes,
    failureCount: diagnostics.failures.length,
    networkEntryCount: diagnostics.networkEntries.length,
  })
}
