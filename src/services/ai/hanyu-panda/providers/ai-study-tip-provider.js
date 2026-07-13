import { resolvePandaWorkerEndpoint } from '../panda-worker-endpoint.js'

const DEFAULT_TIMEOUT_MS = 12_000

function createRequestId() {
  return globalThis.crypto?.randomUUID?.()
    || 'study_tip_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9)
}

function safeFacts(facts = {}) {
  return {
    targetLessonId: facts.targetLessonId || null,
    targetLessonTitle: String(facts.targetLessonTitle || '').slice(0, 160),
    reasonCode: String(facts.reasonCode || '').slice(0, 80),
    weakQuestionCount: Math.max(0, Number(facts.weakQuestionCount || 0)),
    reviewDueCount: Math.max(0, Number(facts.reviewDueCount || 0)),
    recentIncorrectCount: Math.max(0, Number(facts.recentIncorrectCount || 0)),
    recentQuizScore: Math.max(0, Math.min(100, Number(facts.recentQuizScore || 0))),
    bestScore: Math.max(0, Math.min(100, Number(facts.bestScore || 0))),
  }
}

export async function requestDailyStudyTip(recommendation, {
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  configuredUrl,
  isProduction = Boolean(import.meta.env?.PROD),
} = {}) {
  const endpoint = resolvePandaWorkerEndpoint('study-tip', configuredUrl, { isProduction })
  if (!endpoint.ok || typeof fetchImpl !== 'function') {
    return {
      ok: false,
      action: 'generate_daily_study_tip',
      error: endpoint.error || 'fetch_unavailable',
      validation: { status: 'rejected', errors: [endpoint.error || 'fetch_unavailable'] },
      meta: { requestId: null, provider: null, model: null, latencyMs: 0 },
    }
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs))
  const requestId = createRequestId()
  const startedAt = Date.now()

  try {
    const response = await fetchImpl(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        action: 'generate_daily_study_tip',
        locale: 'vi',
        facts: safeFacts(recommendation.facts),
        allowedAction: {
          type: recommendation.allowedAction.type,
          targetId: recommendation.allowedAction.targetId,
        },
        requestId,
      }),
    })
    const text = await response.text()
    let payload = null
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
    if (!response.ok || !payload) {
      return {
        ok: false,
        action: 'generate_daily_study_tip',
        error: payload?.error || 'study_tip_http_' + response.status,
        validation: payload?.validation || { status: 'rejected', errors: ['invalid_response'] },
        meta: {
          requestId: payload?.meta?.requestId || payload?.requestId || requestId,
          provider: payload?.meta?.provider || null,
          model: payload?.meta?.model || null,
          latencyMs: Number(payload?.meta?.latencyMs || Date.now() - startedAt),
        },
      }
    }
    return payload
  } catch (error) {
    return {
      ok: false,
      action: 'generate_daily_study_tip',
      error: error?.name === 'AbortError' ? 'study_tip_timeout' : 'study_tip_network_error',
      validation: {
        status: 'rejected',
        errors: [error?.name === 'AbortError' ? 'timeout' : 'network_error'],
      },
      meta: {
        requestId,
        provider: null,
        model: null,
        latencyMs: Math.max(0, Date.now() - startedAt),
      },
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

export const __test__ = { safeFacts }
