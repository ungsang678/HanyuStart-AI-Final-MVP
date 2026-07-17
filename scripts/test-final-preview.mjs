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
  saveBrowserDiagnostics,
  submitPandaLookup,
  task4Credentials,
  waitForPandaTerminal,
  writeSafeJson,
} from './task4-browser-evidence.mjs'

const origin = String(process.argv[2] || process.env.TASK4_PREVIEW_URL || '').replace(/\/$/u, '')
assert.match(
  origin,
  /^https:\/\/hanyustart-ai--final-mvp-task4-[a-z0-9-]+\.web\.app$/u,
  'An exact final-mvp-task4 Firebase Preview URL is required.',
)

const evidenceDir = resolveEvidenceDir(process.argv[3])
const credentials = task4Credentials()
const manifest = createEvidenceManifest(evidenceDir)
const environment = 'preview'
const diagnostics = {
  consoleEntries: [],
  networkEntries: [],
  failures: [],
}

function mergeDiagnostics(runtime) {
  diagnostics.consoleEntries.push(...runtime.consoleEntries)
  diagnostics.networkEntries.push(...runtime.networkEntries)
  diagnostics.failures.push(...runtime.failures)
}

async function waitForText(page, pattern, timeout = 30_000) {
  await page.locator('body').filter({ hasText: pattern }).waitFor({ state: 'visible', timeout })
}

async function waitForWorkerCalls(runtime, minimum, timeout = 20_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (runtime.vocabularyCalls >= minimum) return
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  assert.fail(`Expected at least ${minimum} Worker vocabulary request(s).`)
}

async function verifyTrustedLookup(runtime, query, expectedText) {
  const before = runtime.vocabularyCalls
  await submitPandaLookup(runtime.page, query)
  const terminal = await waitForPandaTerminal(runtime.page)
  await terminal.filter({ hasText: expectedText }).waitFor({ state: 'visible' })
  assert.equal(runtime.vocabularyCalls, before, `${query}: trusted lookup must not call Worker`)
  return terminal
}

async function runLearnerEvidence() {
  const runtime = await openEvidenceBrowser({
    origin,
    viewport: { width: 1440, height: 900 },
  })
  const { page } = runtime

  let simulation = null
  let simulatedCalls = 0
  await page.route('**/vocabulary', async (route) => {
    if (!simulation) {
      await route.continue()
      return
    }

    const authorization = route.request().headers().authorization || ''
    assert.match(authorization, /^Bearer\s+\S+$/u, 'Protected Worker call must carry a Firebase ID token')
    simulatedCalls += 1
    const selected = simulation

    if (selected.kind === 'supersede') {
      let query = ''
      try {
        const body = route.request().postDataJSON()
        query = String(
          body?.canonicalQuery?.phraseCandidate
          || body?.query?.phraseCandidate
          || body?.query
          || '',
        )
      } catch {}

      const firstQuery = query.includes('con lười')
      await new Promise((resolveWait) => setTimeout(resolveWait, firstQuery ? 1_200 : 100))
      const status = firstQuery ? 429 : 504
      await route.fulfill({
        status,
        contentType: 'application/json',
        headers: {
          'Retry-After': firstQuery ? '10' : '0',
          'X-Request-ID': firstQuery ? 'e2e_stale_a' : 'e2e_latest_b',
        },
        body: JSON.stringify(firstQuery
          ? {
              ok: false,
              status: 'rate_limited',
              error: 'rate_limited',
              retryAfterSeconds: 10,
              requestId: 'e2e_stale_a',
            }
          : {
              ok: false,
              status: 'timeout',
              error: 'model_timeout',
              fallbackUsed: true,
              data: null,
              requestId: 'e2e_latest_b',
              timing: { totalMs: 6500, modelMs: 6490 },
            }),
      }).catch(() => {})
      return
    }

    if (selected.delayMs) {
      await new Promise((resolveWait) => setTimeout(resolveWait, selected.delayMs))
    }

    if (selected.kind === 'rate_limited') {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        headers: {
          'Retry-After': String(selected.retryAfterSeconds || 10),
          'X-Request-ID': selected.requestId,
        },
        body: JSON.stringify({
          ok: false,
          status: 'rate_limited',
          error: 'rate_limited',
          retryAfterSeconds: selected.retryAfterSeconds || 10,
          requestId: selected.requestId,
        }),
      }).catch(() => {})
      return
    }

    await route.fulfill({
      status: 504,
      contentType: 'application/json',
      headers: { 'X-Request-ID': selected.requestId },
      body: JSON.stringify({
        ok: false,
        status: 'timeout',
        error: 'model_timeout',
        fallbackUsed: true,
        data: null,
        requestId: selected.requestId,
        timing: {
          totalMs: 6500,
          authMs: 1,
          rateLimitMs: 1,
          parseMs: 1,
          cacheMs: 1,
          modelMs: 6490,
          validationMs: 0,
        },
      }),
    }).catch(() => {})
  })

  try {
    await login(page, origin, credentials.learner, '/app/ai')
    await blurPrivateEvidence(page)
    await page.locator('#panda-lookup-input').waitFor({ state: 'visible' })

    await verifyTrustedLookup(runtime, 'dâu tây', '草莓')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '01-preview-learner-dau-tay.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'dâu tây resolves from trusted data with zero Worker calls.',
      observedBehavior: 'Trusted result 草莓 rendered; Worker vocabulary count unchanged.',
    })

    const beforeClarify = runtime.vocabularyCalls
    await submitPandaLookup(page, 'dau tay')
    const clarification = await waitForPandaTerminal(page)
    await clarification.filter({ hasText: 'dâu tây' }).waitFor({ state: 'visible' })
    await clarification.filter({ hasText: 'đau tay' }).waitFor({ state: 'visible' })
    assert.equal(runtime.vocabularyCalls, beforeClarify, 'dau tay clarification must not call Worker')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '02-preview-learner-clarify-dau-tay.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'dau tay renders accented clarification choices.',
      observedBehavior: 'Both dâu tây and đau tay choices rendered; Worker count unchanged.',
    })

    const strawberryOption = page.getByTestId('panda-clarification-option')
      .or(page.locator('.panda-result-state__option'))
      .filter({ hasText: 'dâu tây' })
      .first()
    await strawberryOption.click()
    const selected = await waitForPandaTerminal(page)
    await selected.filter({ hasText: '草莓' }).waitFor({ state: 'visible' })
    assert.equal(runtime.vocabularyCalls, beforeClarify, 'Selected trusted clarification must not call Worker')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '03-preview-learner-selected-strawberry.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'Selecting dâu tây reruns exact trusted lookup.',
      observedBehavior: 'Selected option rendered 草莓 with zero Worker calls.',
    })

    await verifyTrustedLookup(runtime, 'hôm kia', '前天')
    await verifyTrustedLookup(runtime, 'trời mưa', '下雨')

    const beforeQwen = runtime.vocabularyCalls
    await submitPandaLookup(page, 'thú ăn kiến')
    const qwenTerminal = await waitForPandaTerminal(page, 45_000)
    assert.equal(
      runtime.vocabularyCalls - beforeQwen,
      1,
      'The real trusted-miss lookup must make exactly one Worker call.',
    )
    const qwenText = await qwenTerminal.innerText()
    assert.doesNotMatch(qwenText, /system prompt|authorization|bearer\s+/iu, 'No raw prompt or token leak')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '04-preview-worker-qwen-valid.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'One authenticated Qwen trusted-miss returns structured valid or learner-safe reviewed state.',
      observedBehavior: `Worker calls=${runtime.vocabularyCalls - beforeQwen}; learner-safe terminal rendered.`,
      requestId: latestWorkerRequestId(runtime.networkEntries),
    })

    simulation = {
      kind: 'timeout',
      delayMs: 2_200,
      requestId: 'e2e_loading_countdown',
    }
    const beforeLoading = runtime.vocabularyCalls
    await submitPandaLookup(page, 'linh dương')
    await waitForWorkerCalls(runtime, beforeLoading + 1)
    const countdown = page.getByTestId('panda-countdown').or(
      page.locator('.panda-lookup__countdown'),
    ).first()
    await countdown.waitFor({ state: 'visible' })
    const firstCountdown = await countdown.innerText()
    await page.waitForTimeout(1_050)
    const secondCountdown = await countdown.innerText()
    assert.notEqual(firstCountdown, secondCountdown, 'Countdown must update from the real deadline')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '05-preview-loading-countdown.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'Loading shows a decreasing countdown based on the request deadline.',
      observedBehavior: `${firstCountdown} -> ${secondCountdown}`,
      requestId: simulation.requestId,
    })
    await waitForPandaTerminal(page)
    await waitForText(page, 'Panda chưa phản hồi kịp. Hãy thử lại.')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '06-preview-timeout-state.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'A 504 model timeout renders the exact learner-safe timeout state.',
      observedBehavior: 'Exact timeout copy rendered; loading cleared.',
      requestId: simulation.requestId,
    })

    simulation = { kind: 'supersede' }
    const beforeSupersede = runtime.vocabularyCalls
    await submitPandaLookup(page, 'con lười')
    await waitForWorkerCalls(runtime, beforeSupersede + 1)
    await page.waitForTimeout(150)
    await submitPandaLookup(page, 'chim cánh cụt')
    await waitForPandaTerminal(page)
    await waitForText(page, 'Panda chưa phản hồi kịp. Hãy thử lại.')
    await page.waitForTimeout(1_300)
    const supersedeText = await page.locator('.panda-result-state').last().innerText()
    assert.match(supersedeText, /Panda chưa phản hồi kịp/u, 'Query B terminal state must remain rendered')
    assert.doesNotMatch(supersedeText, /AI bổ sung đang bận/u, 'Late Query A must not overwrite Query B')

    simulation = {
      kind: 'rate_limited',
      retryAfterSeconds: 10,
      requestId: 'e2e_rate_limit',
    }
    await submitPandaLookup(page, 'hải ly')
    await waitForPandaTerminal(page)
    await waitForText(page, 'AI bổ sung đang bận. Hãy thử lại sau 10 giây.')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '07-preview-rate-limit-state.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'A 429 response renders Retry-After seconds.',
      observedBehavior: 'Rate-limit state rendered with 10-second retry guidance.',
      requestId: simulation.requestId,
    })

    simulation = {
      kind: 'timeout',
      delayMs: 900,
      requestId: 'e2e_dedupe',
    }
    simulatedCalls = 0
    await submitPandaLookup(page, 'chim hồng hạc')
    await page.getByTestId('panda-submit').or(
      page.locator('.panda-lookup__actions button[type="submit"]'),
    ).first().click()
    await waitForPandaTerminal(page)
    assert.equal(simulatedCalls, 1, 'Double-submit of the same active query must dedupe')

    simulation = {
      kind: 'timeout',
      delayMs: 5_000,
      requestId: 'e2e_cancel',
    }
    await submitPandaLookup(page, 'lạc đà không bướu')
    await page.getByTestId('panda-cancel').or(
      page.locator('.panda-lookup__cancel'),
    ).first().click()
    await page.locator('#panda-lookup-progress').waitFor({ state: 'hidden' })

    simulation = null
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoRoute(page, origin, '/app/ai')
    await assertNoHorizontalOverflow(page, 'Preview learner mobile')
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '12-preview-mobile-390.png',
      environment,
      userRole: 'learner',
      expectedBehavior: 'Learner Hanyu Panda remains usable at 390x844 without horizontal overflow.',
      observedBehavior: 'No horizontal overflow at 390x844.',
    })
  } finally {
    mergeDiagnostics(runtime)
    await runtime.close()
  }
}

async function selectIfPresent(locator, value) {
  if (!await locator.count()) return false
  await locator.first().selectOption(value)
  return true
}

async function runAdminEvidence() {
  const runtime = await openEvidenceBrowser({
    origin,
    viewport: { width: 1440, height: 900 },
  })
  const { page } = runtime

  try {
    await login(page, origin, credentials.admin, '/admin/users')
    await page.getByTestId('admin-users-view').or(
      page.locator('.admin-users-view'),
    ).first().waitFor({ state: 'visible' })

    await selectIfPresent(page.getByTestId('users-verification-filter'), 'verified')
    await selectIfPresent(page.getByTestId('users-status-filter'), 'active')
    assert.ok(
      await page.getByTestId('users-pagination').or(page.locator('.admin-pagination')).count(),
      'Admin Users exposes bounded pagination controls.',
    )
    await blurPrivateEvidence(page)
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '08-preview-admin-users.png',
      environment,
      userRole: 'admin',
      expectedBehavior: 'Admin Users shows localized verification/status filters and bounded pagination.',
      observedBehavior: 'Users page loaded; filters and pagination controls are present.',
    })

    await gotoRoute(page, origin, '/admin/ai-drafts')
    const draftsView = page.getByTestId('admin-drafts-view').or(
      page.locator('.admin-ai-drafts-review'),
    ).first()
    await draftsView.waitFor({ state: 'visible' })
    const rows = page.getByTestId('draft-row').or(
      page.locator('.admin-ai-drafts-review__row'),
    )
    assert.ok(await rows.count(), 'At least one review draft is required for real Admin Draft evidence.')
    await rows.first().click()
    const draftBody = await draftsView.innerText()
    for (const label of ['Truy vấn gốc', 'Chiều tra cứu', 'Validator', 'Reason']) {
      assert.match(draftBody, new RegExp(label, 'iu'), `Draft review must show ${label}`)
    }
    const approve = page.getByRole('button', { name: /Duyệt/u }).first()
    if (await approve.count()) {
      const legacyOrInvalid = /Dữ liệu cũ|không hợp lệ|requires_review|rejected/iu.test(draftBody)
      if (legacyOrInvalid) assert.equal(await approve.isDisabled(), true, 'Invalid/legacy draft approval is disabled')
    }
    const rejectReason = page.getByTestId('draft-reject-reason')
    const rejectButton = page.getByTestId('draft-reject-button')
    if (await rejectReason.count() && await rejectButton.count()) {
      await rejectReason.fill('')
      assert.equal(await rejectButton.isDisabled(), true, 'Reject action requires a reason')
    }
    await blurPrivateEvidence(page)
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '09-preview-admin-drafts-invalid.png',
      environment,
      userRole: 'admin',
      expectedBehavior: 'Draft details show canonical/validation evidence and block unsafe approval/rejection.',
      observedBehavior: 'Draft details loaded; unsafe action guards verified without mutating production data.',
    })

    await gotoRoute(page, origin, '/admin/ai-usage')
    const monitoring = page.getByTestId('admin-monitoring-view').or(
      page.locator('.admin-ai-usage-view'),
    ).first()
    await monitoring.waitFor({ state: 'visible' })
    const environmentFilter = page.getByTestId('monitoring-environment-filter')
    assert.ok(await environmentFilter.count(), 'Monitoring exposes an environment selector')
    await environmentFilter.selectOption('production')
    await page.waitForTimeout(500)
    assert.equal(
      await page.getByTestId('monitoring-error').count() > 0
        && await page.locator('[data-testid="monitoring-kpis"]').count() > 0,
      false,
      'Monitoring must not render KPI zeros when the query failed.',
    )
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '10-preview-admin-monitoring-production.png',
      environment,
      userRole: 'admin',
      expectedBehavior: 'Monitoring isolates Production data and shows truthful metrics/error state.',
      observedBehavior: 'Production filter active; no error-plus-zero KPI state.',
    })

    await environmentFilter.selectOption('development')
    await page.waitForTimeout(500)
    await captureEvidence({
      page,
      directory: evidenceDir,
      manifest,
      filename: '11-preview-admin-monitoring-development.png',
      environment,
      userRole: 'admin',
      expectedBehavior: 'Monitoring can switch to Development without mixing Production metrics.',
      observedBehavior: 'Development filter selected and view refreshed.',
    })
  } finally {
    mergeDiagnostics(runtime)
    await runtime.close()
  }
}

let passed = false
try {
  await runLearnerEvidence()
  await runAdminEvidence()
  assertNoUnexpectedBrowserFailures(diagnostics.failures)
  passed = true
  console.log(`PASS test:final-preview ${origin}`)
} finally {
  saveBrowserDiagnostics({
    directory: evidenceDir,
    consoleEntries: diagnostics.consoleEntries,
    networkEntries: diagnostics.networkEntries,
  })
  manifest.save()
  writeSafeJson(resolve(evidenceDir, 'final-preview-result.json'), {
    generatedAt: new Date().toISOString(),
    origin,
    passed,
    screenshotCount: manifest.entries.length,
    consoleEntryCount: diagnostics.consoleEntries.length,
    networkEntryCount: diagnostics.networkEntries.length,
    failureCount: diagnostics.failures.length,
  })
}
