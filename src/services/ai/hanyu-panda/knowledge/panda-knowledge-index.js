import { PANDA_INTERNAL_KNOWLEDGE } from './panda-internal-knowledge.js'
import { findCuratedVocabularyByVietnamese, findCuratedVocabularyByHanzi } from './panda-curated-overrides.js'
import { getCuratedGrammar } from './panda-grammar-curated.js'
import * as NORM from './panda-data-normalizer.js'

export const normalizePandaText = NORM.normalizePandaText
export const normalizeChineseText = NORM.normalizeChineseText
export const tokenizePandaText = NORM.tokenizePandaText
export const isWordLikeMatch = NORM.isWordLikeMatch
export const stripVietnameseTones = NORM.stripVietnameseTones

function buildIndexes() {
  const vocabularyByHanzi = new Map()
  const vocabularyByNormalizedKeyword = new Map()
  const vocabularyById = new Map()
  const hanziByChar = new Map()
  const grammarByKeyword = new Map()
  const grammarById = new Map()
  const dialogueByTopic = new Map()
  const topicById = new Map()
  const topicByKeyword = new Map()
  const examplesByVocabId = new Map()

  for (const item of PANDA_INTERNAL_KNOWLEDGE.vocabulary) {
    vocabularyById.set(item.id, item)
    vocabularyByHanzi.set(normalizeChineseText(item.hanzi), item)
    if (item.traditional) vocabularyByHanzi.set(normalizeChineseText(item.traditional), item)

    for (const keyword of item.keywordsVi || []) {
      const key = normalizePandaText(keyword)
      if (!key) continue
      if (!vocabularyByNormalizedKeyword.has(key)) vocabularyByNormalizedKeyword.set(key, [])
      vocabularyByNormalizedKeyword.get(key).push(item)
    }

    if (item.meaningVi) {
      const key = normalizePandaText(item.meaningVi)
      if (!vocabularyByNormalizedKeyword.has(key)) vocabularyByNormalizedKeyword.set(key, [])
      vocabularyByNormalizedKeyword.get(key).push(item)
    }
  }

  for (const item of PANDA_INTERNAL_KNOWLEDGE.hanzi || []) {
    hanziByChar.set(item.char, item)
  }

  for (const pattern of PANDA_INTERNAL_KNOWLEDGE.grammarPatterns) {
    grammarById.set(pattern.id, { ...pattern, isCurated: false })
    for (const keyword of [pattern.pattern, pattern.titleVi, ...(pattern.keywords || [])]) {
      const key = normalizePandaText(keyword)
      if (!key) continue
      if (!grammarByKeyword.has(key)) grammarByKeyword.set(key, [])
      grammarByKeyword.get(key).push({ ...pattern, isCurated: false })
    }
  }

  for (const pattern of getCuratedGrammar()) {
    grammarById.set(pattern.id, { ...pattern, isCurated: true })
    for (const keyword of [pattern.pattern, pattern.titleVi, pattern.structure, ...(pattern.keywords || [])]) {
      const key = normalizePandaText(keyword)
      if (!key) continue
      if (!grammarByKeyword.has(key)) grammarByKeyword.set(key, [])
      // Curated grammar inserted at the beginning so it wins over generated.
      grammarByKeyword.get(key).unshift({ ...pattern, isCurated: true })
    }
  }

  for (const dialogue of PANDA_INTERNAL_KNOWLEDGE.dialogueTemplates) {
    if (!dialogueByTopic.has(dialogue.topic)) dialogueByTopic.set(dialogue.topic, [])
    dialogueByTopic.get(dialogue.topic).push(dialogue)
  }

  for (const topic of PANDA_INTERNAL_KNOWLEDGE.topics) {
    topicById.set(topic.id, topic)
    for (const keyword of [topic.id, topic.titleVi, topic.titleZh, ...(topic.keywordsVi || [])]) {
      const key = normalizePandaText(keyword)
      if (key) topicByKeyword.set(key, topic)
    }
  }

  for (const example of PANDA_INTERNAL_KNOWLEDGE.exampleSentences || []) {
    for (const vocabId of example.linkedVocabIds || []) {
      if (!examplesByVocabId.has(vocabId)) examplesByVocabId.set(vocabId, [])
      examplesByVocabId.get(vocabId).push(example)
    }
  }

  return Object.freeze({
    vocabularyByHanzi,
    vocabularyByNormalizedKeyword,
    vocabularyById,
    hanziByChar,
    grammarByKeyword,
    grammarById,
    dialogueByTopic,
    topicById,
    topicByKeyword,
    examplesByVocabId,
  })
}

let cachedIndex = null

export function getPandaKnowledgeIndex() {
  if (!cachedIndex) cachedIndex = buildIndexes()
  return cachedIndex
}

export function findVocabularyByHanzi(hanzi) {
  return getPandaKnowledgeIndex().vocabularyByHanzi.get(normalizeChineseText(hanzi)) || null
}

export function findVocabularyByPinyin(pinyin) {
  const normalized = normalizePandaText(pinyin)
  if (!normalized) return null
  const index = getPandaKnowledgeIndex()
  for (const entry of index.vocabularyById.values()) {
    if (!entry.pinyin) continue
    const pinyinNorm = normalizePandaText(entry.pinyin)
    if (pinyinNorm === normalized || pinyinNorm.replace(/\s+/g, '') === normalized) return entry
  }
  return null
}

export function findVocabularyByVietnamese(keyword) {
  const normalized = normalizePandaText(keyword)
  if (!normalized) return []

  const index = getPandaKnowledgeIndex()
  const exact = index.vocabularyByNormalizedKeyword.get(normalized) || []
  if (exact.length) return exact

  const matches = []
  for (const [key, items] of index.vocabularyByNormalizedKeyword.entries()) {
    // Skip very short keys to avoid false-positive substring matches.
    if (key.length < 3) continue
    if (isWordLikeMatch(normalized, key) || isWordLikeMatch(key, normalized)) {
      for (const item of items) if (!matches.some((x) => x.id === item.id)) matches.push(item)
    }
  }
  return matches
}

// True when `text` contains Chinese characters.
function hasChar(value) {
  return /[\u4e00-\u9fff]/.test(String(value))
}

export function findGrammarPatternsByText(text) {
  const normalized = normalizePandaText(text)
  if (!normalized) return []

  const matches = []
  const index = getPandaKnowledgeIndex()
  for (const [key, items] of index.grammarByKeyword.entries()) {
    // Skip single-token Vietnamese-only keywords shorter than 4 characters
    // to avoid false positives on common words like "la" (là).
    const tokens = tokenizePandaText(key)
    if (tokens.length === 1 && !hasChar(key) && key.length < 4) continue

    // Use word-boundary matching to avoid substring false positives.
    if (isWordLikeMatch(normalized, key) || isWordLikeMatch(key, normalized)) {
      for (const item of items) if (!matches.some((x) => x.id === item.id)) matches.push(item)
    }
  }
  return matches
}

export function findTopicByText(text) {
  const normalized = normalizePandaText(text)
  if (!normalized) return null

  const index = getPandaKnowledgeIndex()
  for (const [keyword, topic] of index.topicByKeyword.entries()) {
    if (normalized.includes(keyword) || keyword.includes(normalized)) return topic
  }
  return null
}

export function getExamplesForVocabulary(vocabId, limit = 3) {
  return (getPandaKnowledgeIndex().examplesByVocabId.get(vocabId) || []).slice(0, limit)
}

export function getDialogueTemplatesByTopic(topicId) {
  return getPandaKnowledgeIndex().dialogueByTopic.get(topicId) || []
}

export function getHanziMetadata(char) {
  return getPandaKnowledgeIndex().hanziByChar.get(char) || null
}

// Unified lookups that layer the runtime curated override overlay on top of the
// generated dataset. Priority:
//   1. curated override exact match
//   2. curated override no-tone alias (already folded into viKeys)
//   3. generated manual Vietnamese data
//   4. generated Chinese/Hanzi data
export function findUnifiedVocabularyByVietnamese(keyword) {
  const normalized = normalizePandaText(keyword)
  if (!normalized) return []

  const curated = findCuratedVocabularyByVietnamese(normalized)
  if (curated.length) return curated

  return findVocabularyByVietnamese(normalized)
}

export function findUnifiedVocabularyByHanzi(hanzi) {
  const curated = findCuratedVocabularyByHanzi(hanzi)
  if (curated) return curated
  return findVocabularyByHanzi(hanzi)
}


function levenshteinDistance(left = '', right = '') {
  const a = String(left)
  const b = String(right)
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  const row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const next = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      previous = row[j]
      row[j] = next
    }
  }
  return row[b.length]
}

function matchScore(query, candidate) {
  const longest = Math.max(query.length, candidate.length, 1)
  return 1 - (levenshteinDistance(query, candidate) / longest)
}

function buildVietnameseMatch(entry, { matchType, score, matchedField }) {
  return {
    entry,
    matchType,
    score,
    matchedField,
  }
}

export function resolveTrustedVietnameseVocabularyMatch(keyword, { allowFuzzy = true } = {}) {
  const normalized = normalizePandaText(keyword)
  if (!normalized) return null

  const curatedExact = Array.from(new Map(findCuratedVocabularyByVietnamese(normalized).map((entry) => [entry.id, entry])).values())
  if (curatedExact.length === 1) {
    return buildVietnameseMatch(curatedExact[0], {
      matchType: 'exact',
      score: 1,
      matchedField: 'curated_alias',
    })
  }

  const index = getPandaKnowledgeIndex()
  const exact = Array.from(new Map((index.vocabularyByNormalizedKeyword.get(normalized) || []).map((entry) => [entry.id, entry])).values())
  if (exact.length === 1) {
    return buildVietnameseMatch(exact[0], {
      matchType: 'exact',
      score: 1,
      matchedField: 'meaning_or_alias',
    })
  }

  const queryTokens = tokenizePandaText(normalized)
  if (!allowFuzzy || queryTokens.length < 1 || queryTokens.length > 3 || normalized.length < 4) return null

  const candidates = []
  for (const [candidateKey, items] of index.vocabularyByNormalizedKeyword.entries()) {
    const candidateTokens = tokenizePandaText(candidateKey)
    if (candidateTokens.length !== queryTokens.length || candidateKey.length < 4) continue
    const score = matchScore(normalized, candidateKey)
    if (score < 0.92) continue
    for (const entry of items) {
      if (!candidates.some((candidate) => candidate.entry.id === entry.id)) {
        candidates.push(buildVietnameseMatch(entry, {
          matchType: 'fuzzy',
          score,
          matchedField: 'meaning_or_alias',
        }))
      }
    }
  }

  candidates.sort((left, right) => right.score - left.score || String(left.entry.id).localeCompare(String(right.entry.id)))
  if (!candidates.length) return null
  if (candidates.length > 1 && candidates[0].score - candidates[1].score < 0.08) return null
  return candidates[0]
}
