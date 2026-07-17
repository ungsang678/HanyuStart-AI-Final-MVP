import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import {
  createPandaCanonicalQueryHash,
} from '../shared/hanyu-panda/canonical-query-core.js'
import {
  VOCABULARY_VALIDATOR_VERSION,
  normalizeChineseHeadword,
  normalizeVietnameseAccented,
  normalizeVietnameseNoTone,
} from '../shared/hanyu-panda/vocabulary-validation-core.js'

export const TEST_ORIGIN = 'http://127.0.0.1:5175'
export const TEST_PROJECT_ID = 'hanyustart-ai'
export const TEST_TOKEN = 'test.token.signature'

export function buildCanonical(input = 'dâu tây') {
  const rawQuery = String(input).normalize('NFC').trim()
  const hasChinese = /[\u3400-\u9fff\uf900-\ufaff]/u.test(rawQuery)
  const hasLatin = /[A-Za-z\u00c0-\u024f\u1e00-\u1eff]/u.test(rawQuery)
  const normalizedAccented = normalizeVietnameseAccented(rawQuery)
  const normalizedNoTone = normalizeVietnameseNoTone(rawQuery)
  const phraseCandidate = hasChinese
    ? normalizeChineseHeadword(rawQuery)
    : normalizedAccented
  const phraseCandidateNoTone = hasChinese
    ? phraseCandidate
    : normalizeVietnameseNoTone(phraseCandidate)
  const canonical = {
    schemaVersion: 2,
    rawQuery,
    displayQuery: rawQuery,
    nfcQuery: rawQuery,
    normalizedAccented,
    normalizedNoTone,
    phraseCandidate,
    phraseCandidateNoTone,
    tokens: phraseCandidate ? (hasChinese ? [phraseCandidate] : phraseCandidate.split(/\s+/)) : [],
    tokensNoTone: phraseCandidateNoTone ? (hasChinese ? [phraseCandidateNoTone] : phraseCandidateNoTone.split(/\s+/)) : [],
    detectedScript: hasChinese && hasLatin ? 'mixed' : hasChinese ? 'hanzi' : hasLatin ? 'latin' : 'empty',
    detectedLanguage: hasChinese && hasLatin ? 'mixed' : hasChinese ? 'zh' : hasLatin ? 'vi' : 'unknown',
    containsChinese: hasChinese,
    containsLatin: hasLatin,
    isNoToneInput: !hasChinese && Boolean(phraseCandidate) && phraseCandidate === phraseCandidateNoTone,
    intent: hasChinese ? 'hanzi_lookup' : 'vocabulary_lookup',
    canonicalIntent: 'vocabulary',
    direction: hasChinese ? 'zh_to_vi' : 'vi_to_zh',
    intentConfidence: 1,
    intentReason: 'test_fixture',
    extractionRule: 'test_fixture',
    extractionConfidence: 1,
    queryHash: '',
  }
  canonical.queryHash = createPandaCanonicalQueryHash(canonical)
  return canonical
}

export function vocabularyBody({
  query = buildCanonical(),
  requestId = 'worker-test-request',
  ...extra
} = {}) {
  return {
    type: 'vocabulary_lookup',
    query,
    validationVersion: VOCABULARY_VALIDATOR_VERSION,
    requestId,
    ...extra,
  }
}

export function vocabularyRequest({
  body = vocabularyBody(),
  origin = TEST_ORIGIN,
  token = TEST_TOKEN,
  contentType = 'application/json',
  requestId = body?.requestId || 'worker-test-request',
  method = 'POST',
  headers = {},
} = {}) {
  const requestHeaders = new Headers(headers)
  if (origin !== null) requestHeaders.set('Origin', origin)
  if (token !== null) requestHeaders.set('Authorization', `Bearer ${token}`)
  if (contentType !== null) requestHeaders.set('Content-Type', contentType)
  if (requestId !== null) requestHeaders.set('X-Request-ID', requestId)
  return new Request('https://worker.test/vocabulary', {
    method,
    headers: requestHeaders,
    body: ['GET', 'HEAD'].includes(method) ? undefined : JSON.stringify(body),
  })
}

export function validStrawberryResult() {
  return {
    response: {
      hanzi: '草莓',
      pinyin: 'cǎoméi',
      meaningVi: 'dâu tây',
      wordType: 'noun',
      examples: [{
        zh: '我喜欢吃草莓。',
        pinyin: 'Wǒ xǐhuān chī cǎoméi.',
        vi: 'Tôi thích ăn dâu tây.',
      }],
      confidence: 'high',
    },
    usage: {
      prompt_tokens: 20,
      completion_tokens: 30,
      total_tokens: 50,
    },
  }
}

export function createRateBindings({ success = true, calls = [] } = {}) {
  const make = (name) => ({
    async limit({ key }) {
      calls.push({ name, key })
      return { success }
    },
  })
  return {
    VOCAB_REQUEST_10S: make('VOCAB_REQUEST_10S'),
    VOCAB_REQUEST_60S: make('VOCAB_REQUEST_60S'),
    VOCAB_MODEL_60S: make('VOCAB_MODEL_60S'),
    STUDY_REQUEST_10S: make('STUDY_REQUEST_10S'),
    STUDY_REQUEST_60S: make('STUDY_REQUEST_60S'),
    STUDY_MODEL_60S: make('STUDY_MODEL_60S'),
  }
}

export function createWorkerEnv({
  aiResult = validStrawberryResult(),
  aiRun = null,
  aiCalls = [],
  rateBindings = createRateBindings(),
  origins = TEST_ORIGIN,
  requireEmailVerified = false,
} = {}) {
  return {
    ALLOWED_ORIGINS: origins,
    FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    REQUIRE_VERIFIED_EMAIL: String(requireEmailVerified),
    ...rateBindings,
    AI: {
      async run(model, payload) {
        aiCalls.push({ model, payload })
        return aiRun ? aiRun(model, payload) : aiResult
      },
    },
  }
}

export function allowTokenVerifier({ uid = 'learner-1', emailVerified = true } = {}) {
  return {
    async verify() {
      return { ok: true, uid, emailVerified }
    },
  }
}

export function createMemoryCache() {
  const values = new Map()
  const calls = { match: [], put: [] }
  return {
    calls,
    values,
    async match(key) {
      calls.match.push(key)
      return values.get(key) || null
    },
    async put(key, value, ttlSeconds) {
      calls.put.push({ key, value, ttlSeconds })
      values.set(key, value)
    },
  }
}

export function quietDependencies(overrides = {}) {
  return {
    tokenVerifier: allowTokenVerifier(),
    logger: () => {},
    hashUid: async () => 'uid-hash',
    cache: null,
    ...overrides,
  }
}

export async function loadWorkerJose() {
  const require = createRequire(new URL(
    '../workers/hanyu-panda-ai-proxy/package.json',
    import.meta.url,
  ))
  return import(pathToFileURL(require.resolve('jose')).href)
}

export async function readJson(response) {
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Expected JSON status=${response.status} body=${text.slice(0, 200)}`)
  }
}
