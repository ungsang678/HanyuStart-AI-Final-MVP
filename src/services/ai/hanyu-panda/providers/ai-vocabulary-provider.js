import { validateVocabularyCandidate } from '../panda-vocabulary-validation.js'
import { PANDA_SOURCES, createRequestId } from '../panda-contract.js'
import { resolvePandaWorkerEndpoint } from '../panda-worker-endpoint.js'

const DEFAULT_AI_PROVIDER = PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
const DEFAULT_TIMEOUT_MS = 35_000

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAiProvider(provider) {
  const normalized = cleanString(provider)
  return normalized === DEFAULT_AI_PROVIDER ? normalized : DEFAULT_AI_PROVIDER
}

function normalizeAiModel(model) {
  const normalized = cleanString(model)
  return normalized ? normalized.slice(0, 160) : null
}

function normalizeLatency(startedAt) {
  return Math.max(0, Math.round(Date.now() - startedAt))
}

function classifyHttpError(response, payload) {
  if (response?.status === 429) return 'rate_limited'
  if (response?.status === 408 || response?.status === 504) return 'timeout'
  return cleanString(payload?.error) || `proxy_http_${response?.status || 'unknown'}`
}

async function readJsonResponse(response) {
  try {
    return { ok: true, data: await response.json() }
  } catch {
    return { ok: false, error: 'invalid_json' }
  }
}

export async function callAiVocabularyLookup(query, {
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const candidate = cleanString(query)
  if (!candidate) {
    return { ok: false, error: 'empty_query', externalAiUsed: false, requestAttempted: false, latencyMs: 0 }
  }

  const vocabularyEndpoint = resolvePandaWorkerEndpoint('vocabulary')
  if (!vocabularyEndpoint.ok) {
    return { ok: false, error: vocabularyEndpoint.error, externalAiUsed: false, requestAttempted: false, latencyMs: 0 }
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, error: 'network_error', externalAiUsed: false, requestAttempted: false, latencyMs: 0 }
  }

  const startedAt = Date.now()
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs))

  try {
    const response = await fetchImpl(vocabularyEndpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        type: 'vocabulary_lookup',
        query: candidate,
        requestId: createRequestId('panda_vocab'),
      }),
      signal: controller.signal,
    })

    const parsed = await readJsonResponse(response)
    const latencyMs = normalizeLatency(startedAt)
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        provider: DEFAULT_AI_PROVIDER,
        model: null,
        status: response?.status || null,
        requestId: null,
        latencyMs,
        externalAiUsed: false,
        requestAttempted: true,
      }
    }

    const provider = normalizeAiProvider(parsed.data?.provider)
    const model = normalizeAiModel(parsed.data?.aiModel || parsed.data?.model)
    const requestId = cleanString(parsed.data?.requestId) || null
    const externalAiUsed = Boolean(parsed.data?.externalAiUsed || parsed.data?.inferenceAttempted)

    if (!response.ok) {
      return {
        ok: false,
        error: classifyHttpError(response, parsed.data),
        provider,
        model,
        status: response.status,
        requestId,
        latencyMs,
        validation: parsed.data?.validation || null,
        externalAiUsed,
        requestAttempted: true,
      }
    }

    if (parsed.data?.ok !== true) {
      return {
        ok: false,
        error: cleanString(parsed.data?.error) || 'proxy_failed',
        provider,
        model,
        requestId,
        latencyMs,
        validation: parsed.data?.validation || null,
        externalAiUsed,
        requestAttempted: true,
      }
    }

    const validationResult = validateVocabularyCandidate(parsed.data.data, { query: candidate })
    if (!validationResult.accepted) {
      return {
        ok: false,
        error: 'invalid_response',
        provider,
        model,
        requestId,
        latencyMs,
        validation: validationResult.validation,
        externalAiUsed,
        requestAttempted: true,
      }
    }

    return {
      ok: true,
      data: validationResult.data,
      validation: validationResult.validation,
      provider,
      model,
      requestId,
      latencyMs,
      externalAiUsed,
      requestAttempted: true,
    }
  } catch (error) {
    return {
      ok: false,
      error: error?.name === 'AbortError' ? 'timeout' : 'network_error',
      provider: DEFAULT_AI_PROVIDER,
      model: null,
      requestId: null,
      latencyMs: normalizeLatency(startedAt),
      externalAiUsed: false,
      requestAttempted: true,
    }
  } finally {
    clearTimeout(timeoutId)
  }
}

export const __test__ = { classifyHttpError, DEFAULT_TIMEOUT_MS }
