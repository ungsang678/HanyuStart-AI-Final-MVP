import { createEmptyAnswer } from '../panda-answer-normalizer.js'
import { PANDA_SOURCES } from '../panda-contract.js'
import { normalizeChineseText, normalizePandaText } from './panda-knowledge-index.js'

const COLLECTIONS = Object.freeze({
  LESSONS: 'lessons',
  VOCABULARIES: 'vocabularies',
})

const OFFICIAL_CACHE_LIMIT = 64
const OFFICIAL_HIT_TTL_MS = 5 * 60 * 1000
const OFFICIAL_MISS_TTL_MS = 45 * 1000
const adapterCaches = new WeakMap()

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
  state.entries.set(key, {
    rows,
    expiresAt: now + (rows.length ? OFFICIAL_HIT_TTL_MS : OFFICIAL_MISS_TTL_MS),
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

function normalizeOfficialVocabulary(entry = {}, lesson = {}) {
  return {
    id: entry.id || entry.vocabularyId || entry.hanzi || '',
    lessonId: entry.lessonId || lesson.id || lesson.lessonId || null,
    hanzi: String(entry.hanzi || '').trim(),
    pinyin: String(entry.pinyin || '').trim(),
    meaningVi: String(entry.meaningVi || '').trim(),
    wordType: String(entry.wordType || 'word').trim() || 'word',
    examples: Array.isArray(entry.examples) ? entry.examples : [],
    source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
    sourceMeta: 'published_lesson_vocabulary',
  }
}

function matchesVocabularyKeyword(entry = {}, keyword = '') {
  const normalizedKeyword = normalizePandaText(keyword)
  const normalizedHanzi = normalizeChineseText(keyword)
  if (!normalizedKeyword && !normalizedHanzi) return false

  const normalizedMeaning = normalizePandaText(entry.meaningVi)
  const normalizedPinyin = normalizePandaText(entry.pinyin)
  const entryHanzi = normalizeChineseText(entry.hanzi)

  return Boolean(
    (normalizedHanzi && entryHanzi === normalizedHanzi)
      || (normalizedKeyword && normalizedMeaning === normalizedKeyword)
      || (normalizedKeyword && normalizedPinyin === normalizedKeyword)
  )
}

function searchMemoryOfficialEntries(adapter, keyword, limit) {
  const rows = Array.isArray(adapter?.officialVocabularyEntries) ? adapter.officialVocabularyEntries : []
  return rows
    .filter((row) => row.lessonStatus === 'published' || row.status === 'published' || row.published === true)
    .map((row) => normalizeOfficialVocabulary(row, { id: row.lessonId }))
    .filter((entry) => matchesVocabularyKeyword(entry, keyword))
    .slice(0, limit)
}

async function readPublishedLessonVocabulary(adapter, keyword, limitCount) {
  const api = adapter.firestoreApi || {}
  const { collection, query, where, getDocs, limit: limitFn } = api
  if (![collection, query, where, getDocs].every((fn) => typeof fn === 'function')) return []

  const lessonsCollection = adapter.collections?.lessons || COLLECTIONS.LESSONS
  const vocabulariesCollection = adapter.collections?.vocabularies || COLLECTIONS.VOCABULARIES
  const lessonLimit = typeof limitFn === 'function' ? limitFn(50) : null
  const lessonQuery = lessonLimit
    ? query(collection(adapter.db, lessonsCollection), where('status', '==', 'published'), lessonLimit)
    : query(collection(adapter.db, lessonsCollection), where('status', '==', 'published'))

  const lessonSnap = await getDocs(lessonQuery)
  const matches = []

  for (const lessonDoc of lessonSnap.docs || []) {
    const lesson = { id: lessonDoc.id, ...lessonDoc.data?.() }
    const vocabRef = collection(adapter.db, lessonsCollection, lessonDoc.id, vocabulariesCollection)
    const vocabSnap = await getDocs(vocabRef)

    for (const vocabDoc of vocabSnap.docs || []) {
      const entry = normalizeOfficialVocabulary({ id: vocabDoc.id, ...vocabDoc.data?.() }, lesson)
      if (matchesVocabularyKeyword(entry, keyword)) matches.push(entry)
      if (matches.length >= limitCount) return matches
    }
  }

  return matches
}

export async function findVocabularyInFirestore({ adapter, keyword, limit = 5 } = {}) {
  if (!keyword) return []

  const memoryMatches = searchMemoryOfficialEntries(adapter, keyword, limit)
  if (memoryMatches.length) return memoryMatches
  if (!isFirestoreReady(adapter)) return []

  const normalizedKey = normalizePandaText(keyword) || normalizeChineseText(keyword)
  const cacheKey = normalizedKey + ':' + Math.max(1, Number(limit || 5))
  const cache = getAdapterCache(adapter)
  const cached = readOfficialCache(cache, cacheKey)
  if (cached) return cached

  if (cache.inFlight.has(cacheKey)) return cache.inFlight.get(cacheKey)

  const request = readPublishedLessonVocabulary(adapter, keyword, limit)
    .then((rows) => {
      writeOfficialCache(cache, cacheKey, rows)
      return rows
    })
    .finally(() => {
      cache.inFlight.delete(cacheKey)
    })
  cache.inFlight.set(cacheKey, request)
  return request
}

export async function findGrammarPatternInFirestore({ adapter, keyword, limit = 5 } = {}) {
  if (!isFirestoreReady(adapter) || !keyword) return []
  return []
}

export async function findDialogueInFirestore({ adapter, topic, limit = 5 } = {}) {
  if (!isFirestoreReady(adapter) || !topic) return []
  return []
}

export async function answerFromFirestoreKnowledge() {
  return createEmptyAnswer({
    title: 'Firestore Knowledge chưa bật đủ UI',
    answer: 'Hanyu Panda sẽ đọc vocabulary chính thức từ published lessons khi adapter Firestore được truyền vào router.',
  })
}

export const __test__ = {
  matchesVocabularyKeyword,
  normalizeOfficialVocabulary,
  readOfficialCache,
  writeOfficialCache,
}
