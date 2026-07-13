// Offline knowledge data access layer for Hanyu Panda.
// All lookups use purely static/offline data — no runtime network calls.
//
// Lookup priority:
//   1. manual curated override exact match
//   2. manual curated override alias/no-tone match
//   3. generated manual Vietnamese data
//   4. generated CC-CEDICT/Unihan metadata
//   5. safe fallback / knowledge gap

import {
  findUnifiedVocabularyByVietnamese,
  findUnifiedVocabularyByHanzi,
  getPandaKnowledgeIndex,
  getHanziMetadata,
  normalizePandaText,
  normalizeChineseText,
  findVocabularyByPinyin,
} from './panda-knowledge-index.js'
import { getCuratedVocabulary } from './panda-curated-overrides.js'

/**
 * Lookup a vocabulary entry by hanzi (simplified or traditional).
 * Returns a vocab-like object or null.
 */
export function lookupByHanzi(hanzi) {
  return findUnifiedVocabularyByHanzi(hanzi) || null
}

/**
 * Lookup vocabulary entries by Vietnamese keyword (with or without diacritics).
 * Returns an array of matching entries (empty = not found).
 */
export function lookupByVietnamese(keyword) {
  return findUnifiedVocabularyByVietnamese(keyword)
}

/**
 * Lookup vocabulary by Vietnamese alias or normalized learner phrasing.
 */
export function lookupByVietnameseAlias(alias) {
  return findUnifiedVocabularyByVietnamese(alias)
}

/**
 * Lookup vocabulary by pinyin (exact match in curated overlay or generated data).
 * Because pinyin can be ambiguous, this is secondary priority.
 */
export function lookupByPinyin(pinyin) {
  const normalized = normalizePandaText(pinyin)
  if (!normalized) return null

  const curated = getCuratedVocabulary().find((entry) => {
    const candidates = [entry.pinyin, ...(entry.aliasesVi || []), ...(entry.aliasesNoTone || [])]
    return candidates.some((candidate) => normalizePandaText(candidate) === normalized || normalizePandaText(candidate).replace(/\s+/g, '') === normalized)
  })
  if (curated) return curated

  return findVocabularyByPinyin(pinyin)
}

/**
 * Lookup by lesson / topic ID.
 */
export function lookupByTopic(topicId) {
  const index = getPandaKnowledgeIndex()
  return index.topicById.get(topicId) || null
}

/**
 * Get all curated overrides for inspection / validation.
 */
export function getAllCuratedVocabulary() {
  return getCuratedVocabulary()
}

export { getHanziMetadata, normalizePandaText, normalizeChineseText }
