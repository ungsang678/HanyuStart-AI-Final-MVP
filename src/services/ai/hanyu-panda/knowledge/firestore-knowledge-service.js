import { createEmptyAnswer } from '../panda-answer-normalizer.js'
import {
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_SOURCES,
} from '../panda-contract.js'
import {
  normalizeChineseText,
  normalizePandaAccentedText,
  normalizePandaNoToneText,
} from './panda-data-normalizer.js'
import { findLoadedLessonContent } from './panda-knowledge-index.js'

const COLLECTIONS = Object.freeze({
  LESSONS: 'lessons',
  VOCABULARIES: 'vocabularies',
  SENTENCE_PATTERNS: 'sentencePatterns',
  DIALOGUES: 'dialogues',
})

const OFFICIAL_CACHE_LIMIT = 64
const OFFICIAL_HIT_TTL_MS = 5 * 60 * 1000
const OFFICIAL_MISS_TTL_MS = 45 * 1000
const adapterCaches = new WeakMap()
const publishedLessonCaches = new WeakMap()
const PUBLISHED_LESSON_CACHE_TTL_MS = 10 * 60 * 1000
const MAX_PUBLISHED_LESSONS_TO_INDEX = 24
const MEANING_ALIAS_SEPARATOR_RE = /[;\n\r；|]+/u

function unique(values = []) {
  return [...new Set(values.filter(Boolean))]
}

function splitMeaningAliases(value = '') {
  return String(value || '')
    .split(MEANING_ALIAS_SEPARATOR_RE)
    .map((item) => item.trim())
    .filter(Boolean)
}

function normalizePinyinKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ü/giu, 'v')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildVocabularyLookupAliases(entry = {}) {
  const meaningAliases = splitMeaningAliases(entry.meaningVi)
  const viAccentedKeys = unique([
    entry.meaningVi,
    ...meaningAliases,
    ...(entry.aliasesVi || []),
    ...(entry.keywordsVi || []),
    ...(entry.viAccentedKeys || []),
  ].map(normalizePandaAccentedText))

  const viNoToneKeys = unique([
    ...meaningAliases.map(normalizePandaNoToneText),
    ...(entry.aliasesNoTone || []),
    ...(entry.viNoToneKeys || []),
    ...viAccentedKeys.map(normalizePandaNoToneText),
  ].map(normalizePandaNoToneText))

  const zhKeys = unique([
    entry.hanzi,
    entry.traditional,
    ...(entry.zhKeys || []),
  ].map(normalizeChineseText))

  const pinyinKeys = unique([
    entry.pinyin,
    ...(entry.pinyinKeys || []),
  ].map(normalizePinyinKey))

  return {
    viAccentedKeys,
    viNoToneKeys,
    zhKeys,
    pinyinKeys,
  }
}

export function buildOfficialVocabularyLookupKeys(entry = {}) {
  const {
    viAccentedKeys,
    viNoToneKeys,
    zhKeys,
    pinyinKeys,
  } = buildVocabularyLookupAliases(entry)

  return {
    viAccentedKeys,
    viNoToneKeys,
    zhKeys,
    pinyinKeys,
    lookupKeys: unique([
      ...zhKeys.map((value) => `zh:${value}`),
      ...viAccentedKeys.map((value) => `vi:${value}`),
      ...viNoToneKeys.map((value) => `vi_nt:${value}`),
      ...pinyinKeys.map((value) => `py:${value}`),
      ...(entry.lookupKeys || []),
    ]),
  }
}

function getAdapterCache(adapter) {
  let state = adapterCaches.get(adapter)
  if (!state) {
    state = { entries: new Map(), inFlight: new Map() }
    adapterCaches.set(adapter, state)
  }
  return state
}

function readOfficialCache(state, key, now = Date.now()) {
  const cached = state.entries.get(key)
  if (!cached) return null
  if (cached.expiresAt <= now) {
    state.entries.delete(key)
    return null
  }

  state.entries.delete(key)
  state.entries.set(key, cached)
  return cached.rows
}

function writeOfficialCache(state, key, rows, now = Date.now()) {
  state.entries.delete(key)

  /**
   * FIX POST-PUBLISH OFFICIAL REUSE:
   * Không negative-cache kết quả rỗng của indexed vocabulary lookup. Một từ
   * có thể vừa được admin publish trong cùng phiên trình duyệt; giữ miss cache
   * sẽ khiến learner tiếp tục thấy kết quả AI cũ dù dữ liệu chính thức đã có.
   */
  if (!Array.isArray(rows) || rows.length === 0) return

  state.entries.set(key, {
    rows,
    expiresAt: now + OFFICIAL_HIT_TTL_MS,
  })

  while (state.entries.size > OFFICIAL_CACHE_LIMIT) {
    state.entries.delete(state.entries.keys().next().value)
  }
}

export function createFirestoreKnowledgeAdapter({ db = null, firestoreApi = null } = {}) {
  return { db, firestoreApi }
}

function isFirestoreReady(adapter) {
  return Boolean(adapter?.db && adapter?.firestoreApi)
}

/**
 * FIX OFFICIAL LOOKUP OBSERVABILITY:
 * Lỗi wiring Firestore phải được phân biệt với trường hợp truy vấn hợp lệ
 * nhưng không tìm thấy dữ liệu. Nếu coi lỗi adapter là một miss bình thường,
 * hệ thống sẽ âm thầm rơi xuống pending draft hoặc External AI.
 */
function createFirestoreLookupError(code, message) {
  const error = new Error(message)
  error.name = 'FirestoreLookupError'
  error.code = code
  return error
}

function normalizeDocSnapshot(docSnap) {
  return {
    id: docSnap?.id || '',
    ...(typeof docSnap?.data === 'function' ? docSnap.data() : {}),
  }
}

async function readPublishedLessonDetails(adapter) {
  const api = adapter?.firestoreApi || {}
  const {
    collection,
    getDocs,
    limit: limitFn,
    query,
    where,
  } = api

  if (![collection, getDocs, query, where].every((fn) => typeof fn === 'function')) {
    return []
  }

  const lessonsCollection = adapter.collections?.lessons || COLLECTIONS.LESSONS
  const constraints = [where('status', '==', 'published')]
  if (typeof limitFn === 'function') constraints.push(limitFn(MAX_PUBLISHED_LESSONS_TO_INDEX))

  const lessonSnapshot = await getDocs(query(
    collection(adapter.db, lessonsCollection),
    ...constraints,
  ))

  const details = await Promise.all((lessonSnapshot.docs || []).map(async (lessonDoc) => {
    const lesson = normalizeDocSnapshot(lessonDoc)
    const lessonId = lesson.id

    const readSubcollection = async (name) => {
      try {
        const snapshot = await getDocs(collection(
          adapter.db,
          lessonsCollection,
          lessonId,
          name,
        ))
        return (snapshot.docs || []).map(normalizeDocSnapshot)
      } catch {
        return []
      }
    }

    const [vocabularies, sentencePatterns, dialogues] = await Promise.all([
      readSubcollection(adapter.collections?.vocabularies || COLLECTIONS.VOCABULARIES),
      readSubcollection(adapter.collections?.sentencePatterns || COLLECTIONS.SENTENCE_PATTERNS),
      readSubcollection(adapter.collections?.dialogues || COLLECTIONS.DIALOGUES),
    ])

    return {
      lesson: {
        ...lesson,
        status: 'published',
        contentStatus: 'published',
      },
      vocabularies,
      sentencePatterns,
      dialogues,
    }
  }))

  return details
}

async function getPublishedLessonDetails(adapter) {
  const memoryDetails = Array.isArray(adapter?.publishedLessonDetails)
    ? adapter.publishedLessonDetails
    : []
  if (memoryDetails.length) return memoryDetails
  if (!isFirestoreReady(adapter)) return []

  const now = Date.now()
  const cached = publishedLessonCaches.get(adapter)
  if (cached?.rows && cached.expiresAt > now) return cached.rows
  if (cached?.inFlight) return cached.inFlight

  const inFlight = readPublishedLessonDetails(adapter)
    .then((rows) => {
      publishedLessonCaches.set(adapter, {
        rows,
        expiresAt: Date.now() + PUBLISHED_LESSON_CACHE_TTL_MS,
        inFlight: null,
      })
      return rows
    })
    .catch(() => {
      publishedLessonCaches.set(adapter, {
        rows: [],
        expiresAt: Date.now() + OFFICIAL_MISS_TTL_MS,
        inFlight: null,
      })
      return []
    })

  publishedLessonCaches.set(adapter, {
    rows: cached?.rows || [],
    expiresAt: cached?.expiresAt || 0,
    inFlight,
  })
  return inFlight
}

/**
 * Exact lookup across published lesson vocabulary, examples, patterns and
 * dialogues. The bounded Firestore scan is cached per browser session so a
 * miss never triggers a full read on every learner request.
 */
export async function findLearningContentInFirestore({
  adapter,
  keyword,
  canonicalQuery = null,
  limit = 10,
} = {}) {
  const queryText = String(
    canonicalQuery?.phraseCandidate
    || keyword
    || canonicalQuery?.displayQuery
    || '',
  ).trim()
  if (!queryText) return []

  const loadedRows = Array.isArray(adapter?.loadedLessonDetails)
    ? adapter.loadedLessonDetails
    : []
  const loadedMatches = findLoadedLessonContent(queryText, loadedRows, { limit })
  if (loadedMatches.length) return loadedMatches

  const lessonDetails = await getPublishedLessonDetails(adapter)
  return findLoadedLessonContent(queryText, lessonDetails, { limit })
}

function createLookupContext({ keyword = '', canonicalQuery = null } = {}) {
  const raw = String(
    canonicalQuery?.phraseCandidate
    || keyword
    || canonicalQuery?.displayQuery
    || '',
  ).trim()

  const accented = normalizePandaAccentedText(
    canonicalQuery?.phraseCandidate
    || canonicalQuery?.normalizedAccented
    || raw,
  )

  const noTone = normalizePandaNoToneText(
    canonicalQuery?.phraseCandidateNoTone
    || canonicalQuery?.normalizedNoTone
    || accented,
  )

  const hanzi = normalizeChineseText(raw)
  const containsHanzi = /[\u4e00-\u9fff]/u.test(raw)

  return {
    raw,
    accented,
    noTone,
    hanzi: containsHanzi ? hanzi : '',
    direction: canonicalQuery?.direction || (containsHanzi ? 'zh_to_vi' : 'vi_to_zh'),
    schemaVersion: canonicalQuery?.schemaVersion || PANDA_QUERY_SCHEMA_VERSION,
    isNoToneInput: typeof canonicalQuery?.isNoToneInput === 'boolean'
      ? canonicalQuery.isNoToneInput
      : Boolean(accented) && accented === noTone,
  }
}

function buildCacheKey(context, limit) {
  return [
    `v${context.schemaVersion}`,
    context.direction,
    `a:${context.accented}`,
    `nt:${context.noTone}`,
    `zh:${context.hanzi}`,
    `l:${Math.max(1, Number(limit || 5))}`,
  ].join('|')
}

function inferPublishedStatus(entry = {}, lesson = {}) {
  return String(
    entry.lessonStatus
    || lesson.status
    || entry.status
    || '',
  ).trim()
}

function normalizeOfficialVocabulary(entry = {}, lesson = {}) {
  const lookup = buildOfficialVocabularyLookupKeys(entry)

  return {
    id: entry.id || entry.vocabularyId || entry.hanzi || '',
    lessonId: entry.lessonId || lesson.id || lesson.lessonId || null,
    hanzi: String(entry.hanzi || '').trim(),
    traditional: String(entry.traditional || '').trim(),
    pinyin: String(entry.pinyin || '').trim(),
    meaningVi: String(entry.meaningVi || '').trim(),
    wordType: String(entry.wordType || 'word').trim() || 'word',
    examples: Array.isArray(entry.examples) ? entry.examples : [],
    aliasesVi: lookup.viAccentedKeys,
    aliasesNoTone: lookup.viNoToneKeys,
    viAccentedKeys: lookup.viAccentedKeys,
    viNoToneKeys: lookup.viNoToneKeys,
    zhKeys: lookup.zhKeys,
    pinyinKeys: lookup.pinyinKeys,
    lookupKeys: lookup.lookupKeys,
    normalizationVersion: Number(entry.normalizationVersion || PANDA_QUERY_SCHEMA_VERSION),
    lessonStatus: inferPublishedStatus(entry, lesson),
    source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
    sourceMeta: 'published_lesson_vocabulary',
  }
}

function matchOfficialVocabulary(entry, context) {
  if (!entry) return null

  if (context.hanzi && entry.zhKeys.includes(context.hanzi)) {
    return {
      entry,
      matchType: 'exact_hanzi',
      matchedKey: `zh:${context.hanzi}`,
    }
  }

  if (!context.isNoToneInput && context.accented && entry.viAccentedKeys.includes(context.accented)) {
    return {
      entry,
      matchType: 'exact_accented',
      matchedKey: `vi:${context.accented}`,
    }
  }

  if (context.noTone && entry.viNoToneKeys.includes(context.noTone)) {
    return {
      entry,
      matchType: 'exact_no_tone',
      matchedKey: `vi_nt:${context.noTone}`,
    }
  }

  const pinyinKey = normalizePinyinKey(context.raw)
  if (pinyinKey && entry.pinyinKeys.includes(pinyinKey)) {
    return {
      entry,
      matchType: 'exact_pinyin',
      matchedKey: `py:${pinyinKey}`,
    }
  }

  return null
}

function attachMatchMeta(match) {
  return {
    ...match.entry,
    matchMeta: {
      matchType: match.matchType,
      matchedKey: match.matchedKey,
      source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
    },
  }
}

function dedupeRows(rows = []) {
  const bySemanticValue = new Map()

  for (const row of rows.filter(Boolean)) {
    const key = [
      normalizeChineseText(row.hanzi || row.traditional || ''),
      normalizePandaAccentedText(row.meaningVi || ''),
    ].join('|')

    if (!bySemanticValue.has(key)) bySemanticValue.set(key, row)
  }

  return [...bySemanticValue.values()]
}

function searchMemoryOfficialEntries(adapter, context, limit) {
  const rows = Array.isArray(adapter?.officialVocabularyEntries)
    ? adapter.officialVocabularyEntries
    : []

  const matches = rows
    .filter((row) => (
      row.lessonStatus === 'published'
      || row.status === 'published'
      || row.published === true
    ))
    .map((row) => normalizeOfficialVocabulary(row, { id: row.lessonId, status: 'published' }))
    .map((entry) => matchOfficialVocabulary(entry, context))
    .filter(Boolean)
    .map(attachMatchMeta)

  return dedupeRows(matches).slice(0, limit)
}

function getLookupKeys(context) {
  return unique([
    context.hanzi ? `zh:${context.hanzi}` : null,
    !context.isNoToneInput && context.accented ? `vi:${context.accented}` : null,
    context.noTone ? `vi_nt:${context.noTone}` : null,
    normalizePinyinKey(context.raw) ? `py:${normalizePinyinKey(context.raw)}` : null,
    normalizePinyinKey(context.accented) ? `py:${normalizePinyinKey(context.accented)}` : null,
    normalizePinyinKey(context.noTone) ? `py:${normalizePinyinKey(context.noTone)}` : null,
  ])
}

async function readLookupKeyVocabulary(adapter, context, limitCount) {
  const api = adapter?.firestoreApi || {}
  const {
    collectionGroup,
    query,
    where,
    getDocs,
    limit: limitFn,
  } = api

  const requiredApi = {
    collectionGroup,
    query,
    where,
    getDocs,
  }
  const missingApi = Object.entries(requiredApi)
    .filter(([, value]) => typeof value !== 'function')
    .map(([name]) => name)

  if (missingApi.length) {
    throw createFirestoreLookupError(
      'firestore_adapter_incomplete',
      `Official vocabulary lookup is missing Firestore APIs: ${missingApi.join(', ')}`,
    )
  }

  const lookupKeys = getLookupKeys(context)
  if (!lookupKeys.length) return []

  const vocabulariesCollection = adapter.collections?.vocabularies || COLLECTIONS.VOCABULARIES

  const matches = []
  for (const lookupKey of lookupKeys) {
    const constraints = [
      where('lookupKeys', 'array-contains', lookupKey),
      where('lessonStatus', '==', 'published'),
    ]

    if (typeof limitFn === 'function') constraints.push(limitFn(limitCount))

    const snap = await getDocs(query(collectionGroup(adapter.db, vocabulariesCollection), ...constraints))

    for (const docSnap of snap.docs || []) {
      const entry = normalizeOfficialVocabulary({
        id: docSnap.id,
        ...docSnap.data?.(),
        lessonStatus: 'published',
      })
      const match = matchOfficialVocabulary(entry, context)
      if (match) matches.push(attachMatchMeta(match))
    }
  }

  return dedupeRows(matches).slice(0, limitCount)
}

export async function findVocabularyInFirestore({
  adapter,
  keyword,
  canonicalQuery = null,
  limit = 10,
} = {}) {
  const context = createLookupContext({ keyword, canonicalQuery })
  if (!context.raw && !context.accented && !context.hanzi) return []

  const boundedLimit = Math.max(1, Math.min(Number(limit || 10), 20))
  const memoryMatches = searchMemoryOfficialEntries(adapter, context, boundedLimit)
  if (memoryMatches.length) return memoryMatches
  if (!isFirestoreReady(adapter)) return []

  const cacheKey = buildCacheKey(context, boundedLimit)
  const cache = getAdapterCache(adapter)
  const cached = readOfficialCache(cache, cacheKey)
  if (cached !== null) return cached

  if (cache.inFlight.has(cacheKey)) return cache.inFlight.get(cacheKey)

  const request = Promise.resolve()
    .then(async () => {
      try {
        const rows = await readLookupKeyVocabulary(
          adapter,
          context,
          boundedLimit,
        )

        writeOfficialCache(cache, cacheKey, rows)
        return rows
      } catch (error) {
        /**
         * FIX OFFICIAL LOOKUP ERROR HANDLING:
         * Lỗi adapter, quyền, index hoặc network không được ghi thành official
         * miss. Request sau phải có thể thử lại thay vì bị cache sai 45 giây.
         */
        if (import.meta.env?.DEV) {
          console.warn(
            '[Hanyu Panda] Official vocabulary lookup failed',
            {
              code: error?.code || 'official_lookup_failed',
              name: error?.name || null,
              message: error?.message || null,
            },
          )
        }

        return []
      }
    })
    .finally(() => {
      cache.inFlight.delete(cacheKey)
    })

  cache.inFlight.set(cacheKey, request)
  return request
}

export async function findGrammarPatternInFirestore({ adapter, keyword, limit = 5 } = {}) {
  const rows = await findLearningContentInFirestore({ adapter, keyword, limit: Math.max(limit, 10) })
  return rows
    .filter((row) => ['pattern', 'pattern_example'].includes(row.contentType))
    .slice(0, limit)
}

export async function findDialogueInFirestore({ adapter, topic, limit = 5 } = {}) {
  const rows = await findLearningContentInFirestore({ adapter, keyword: topic, limit: Math.max(limit, 10) })
  return rows
    .filter((row) => row.contentType === 'dialogue')
    .slice(0, limit)
}

export async function answerFromFirestoreKnowledge() {
  return createEmptyAnswer({
    title: 'Firestore Knowledge chưa bật đủ UI',
    answer: 'Hanyu Panda sẽ đọc vocabulary chính thức từ published lessons khi adapter Firestore được truyền vào router.',
  })
}

export const __test__ = {
  buildCacheKey,
  createLookupContext,
  matchOfficialVocabulary,
  normalizeOfficialVocabulary,
  readLookupKeyVocabulary,
  getLookupKeys,
  createFirestoreLookupError,
  readOfficialCache,
  writeOfficialCache,
}
