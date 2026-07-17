import { PANDA_INTERNAL_KNOWLEDGE } from './panda-internal-knowledge.js'
import {
  findCuratedVocabularyByAccentedVietnamese,
  findCuratedVocabularyByHanzi,
  findCuratedVocabularyByNoToneVietnamese,
  getCuratedVocabulary,
} from './panda-curated-overrides.js'
import { getCuratedGrammar } from './panda-grammar-curated.js'
import * as NORM from './panda-data-normalizer.js'

export const normalizePandaText = NORM.normalizePandaText
export const normalizePandaAccentedText = NORM.normalizePandaAccentedText
export const normalizePandaNoToneText = NORM.normalizePandaNoToneText
export const normalizeChineseText = NORM.normalizeChineseText
export const normalizeLookupText = NORM.normalizeLookupText
export const normalizePinyinLookupText = NORM.normalizePinyinLookupText
export const tokenizePandaText = NORM.tokenizePandaText
export const isWordLikeMatch = NORM.isWordLikeMatch
export const stripVietnameseTones = NORM.stripVietnameseTones

export const TRUSTED_LOOKUP_STATUSES = Object.freeze({
  MATCHED: 'matched',
  CLARIFY: 'clarify',
  NOT_FOUND: 'not_found',
})

function uniqueById(entries = []) {
  const map = new Map()
  for (const entry of entries.filter(Boolean)) {
    const key = String(entry.id || `${entry.hanzi}|${entry.meaningVi}`)
    if (!map.has(key)) map.set(key, entry)
  }
  return [...map.values()]
}

function semanticKey(entry = {}) {
  return [
    normalizeChineseText(entry.hanzi || entry.traditional || ''),
    normalizePandaAccentedText(entry.meaningVi || ''),
  ].join('|')
}

function sourcePriority(entry = {}) {
  if (entry.source === 'manual_curated') return 30
  if (entry.source === 'official_firestore') return 20
  return 10
}

export function dedupeTrustedVocabulary(entries = []) {
  const bySemanticValue = new Map()

  for (const entry of entries.filter(Boolean)) {
    const key = semanticKey(entry)
    if (!key || key === '|') continue

    const current = bySemanticValue.get(key)
    if (!current || sourcePriority(entry) > sourcePriority(current)) {
      bySemanticValue.set(key, entry)
    }
  }

  return [...bySemanticValue.values()]
}

function addToArrayIndex(map, key, entry) {
  if (!key || !entry) return
  const items = map.get(key) || []
  if (!items.some((item) => item.id === entry.id)) items.push(entry)
  map.set(key, items)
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

function vocabularyAccentedKeys(item = {}) {
  return [...new Set([
    item.meaningVi,
    ...(item.keywordsVi || []),
    ...(item.aliasesVi || []),
  ]
    .map(normalizePandaAccentedText)
    .filter(Boolean))]
}

function vocabularyNoToneKeys(item = {}) {
  return [...new Set([
    ...(item.aliasesNoTone || []),
    ...vocabularyAccentedKeys(item),
  ]
    .map(normalizePandaNoToneText)
    .filter(Boolean))]
}

function buildIndexes() {
  const vocabularyByHanzi = new Map()
  const vocabularyByViAccented = new Map()
  const vocabularyByViNoTone = new Map()
  const vocabularyByPinyin = new Map()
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

    const simplified = normalizeChineseText(item.hanzi)
    const traditional = normalizeChineseText(item.traditional)
    if (simplified) vocabularyByHanzi.set(simplified, item)
    if (traditional) vocabularyByHanzi.set(traditional, item)

    for (const key of vocabularyAccentedKeys(item)) {
      addToArrayIndex(vocabularyByViAccented, key, item)
    }

    for (const key of vocabularyNoToneKeys(item)) {
      addToArrayIndex(vocabularyByViNoTone, key, item)
    }

    const pinyinKey = normalizePinyinKey(item.pinyin)
    if (pinyinKey) addToArrayIndex(vocabularyByPinyin, pinyinKey, item)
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
    vocabularyByViAccented,
    vocabularyByViNoTone,
    // Compatibility alias for old callers. It is explicitly the no-tone map.
    vocabularyByNormalizedKeyword: vocabularyByViNoTone,
    vocabularyByPinyin,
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
  const key = normalizeChineseText(hanzi)
  return key ? (getPandaKnowledgeIndex().vocabularyByHanzi.get(key) || null) : null
}

export function findVocabularyByPinyin(pinyin) {
  const key = normalizePinyinKey(pinyin)
  if (!key) return null
  const candidates = getPandaKnowledgeIndex().vocabularyByPinyin.get(key) || []
  return candidates.length === 1 ? candidates[0] : null
}

export function findVocabularyByAccentedVietnamese(keyword) {
  const key = normalizePandaAccentedText(keyword)
  if (!key) return []
  return uniqueById(getPandaKnowledgeIndex().vocabularyByViAccented.get(key) || [])
}

export function findVocabularyByNoToneVietnamese(keyword) {
  const key = normalizePandaNoToneText(keyword)
  if (!key) return []
  return uniqueById(getPandaKnowledgeIndex().vocabularyByViNoTone.get(key) || [])
}

// Compatibility lookup. Exact accented matches win; otherwise no-tone matches
// are returned as an array so callers can detect collisions.
export function findVocabularyByVietnamese(keyword) {
  const accented = findVocabularyByAccentedVietnamese(keyword)
  if (accented.length) return accented
  return findVocabularyByNoToneVietnamese(keyword)
}

function hasChar(value) {
  return /[\u4e00-\u9fff]/.test(String(value))
}

export function findGrammarPatternsByText(text) {
  const normalized = normalizePandaText(text)
  if (!normalized) return []

  const matches = []
  const index = getPandaKnowledgeIndex()
  for (const [key, items] of index.grammarByKeyword.entries()) {
    const tokens = tokenizePandaText(key)
    if (tokens.length === 1 && !hasChar(key) && key.length < 4) continue

    if (isWordLikeMatch(normalized, key) || isWordLikeMatch(key, normalized)) {
      for (const item of items) {
        if (!matches.some((candidate) => candidate.id === item.id)) matches.push(item)
      }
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

function normalizeLessonExample(example = {}) {
  return {
    zh: String(
      example.zh
      || example.hanzi
      || example.lineHanzi
      || example.patternHanzi
      || '',
    ).trim(),
    pinyin: String(
      example.pinyin
      || example.linePinyin
      || example.patternPinyin
      || '',
    ).trim(),
    vi: String(
      example.vi
      || example.meaningVi
      || example.lineMeaningVi
      || '',
    ).trim(),
  }
}

function lessonContentRows(lessonRow = {}) {
  const detail = lessonRow?.lesson
    ? lessonRow
    : {
      lesson: lessonRow,
      vocabularies: lessonRow.vocabularies,
      sentencePatterns: lessonRow.sentencePatterns,
      dialogues: lessonRow.dialogues,
    }

  const lesson = detail.lesson || {}
  const lessonId = lesson.id || lesson.lessonId || lessonRow.id || lessonRow.lessonId || ''
  const lessonStatus = lesson.contentStatus || lesson.status || lessonRow.contentStatus || lessonRow.status || 'published'
  if (lessonStatus !== 'published') return []

  const rows = []

  for (const item of detail.vocabularies || []) {
    const vocabulary = {
      ...item,
      id: item.id || `${lessonId}:vocabulary:${item.hanzi || item.meaningVi || rows.length}`,
      lessonId,
      source: 'official_firestore',
      sourceMeta: 'loaded_published_lesson',
      lessonStatus: 'published',
      examples: (item.examples || []).map(normalizeLessonExample),
    }
    rows.push({ contentType: 'vocabulary', entry: vocabulary })

    for (const example of vocabulary.examples) {
      rows.push({
        contentType: 'example',
        entry: {
          id: `${vocabulary.id}:example:${rows.length}`,
          lessonId,
          hanzi: example.zh,
          pinyin: example.pinyin,
          meaningVi: example.vi,
          wordType: 'sentence',
          examples: [],
          source: 'official_firestore',
          sourceMeta: 'loaded_vocabulary_example',
          lessonStatus: 'published',
        },
      })
    }
  }

  for (const item of detail.sentencePatterns || detail.patterns || []) {
    const examples = (item.examples || []).map(normalizeLessonExample)
    const pattern = {
      id: item.id || `${lessonId}:pattern:${item.patternHanzi || item.meaningVi || rows.length}`,
      lessonId,
      hanzi: String(item.patternHanzi || item.pattern || '').trim(),
      pinyin: String(item.patternPinyin || item.pinyin || '').trim(),
      meaningVi: String(item.meaningVi || item.explanationVi || '').trim(),
      wordType: 'pattern',
      examples,
      notesVi: item.explanationVi ? [String(item.explanationVi).trim()] : [],
      source: 'official_firestore',
      sourceMeta: 'loaded_sentence_pattern',
      lessonStatus: 'published',
    }
    rows.push({ contentType: 'pattern', entry: pattern })

    for (const example of examples) {
      rows.push({
        contentType: 'pattern_example',
        entry: {
          id: `${pattern.id}:example:${rows.length}`,
          lessonId,
          hanzi: example.zh,
          pinyin: example.pinyin,
          meaningVi: example.vi,
          wordType: 'sentence',
          examples: [],
          source: 'official_firestore',
          sourceMeta: 'loaded_pattern_example',
          lessonStatus: 'published',
        },
      })
    }
  }

  for (const item of detail.dialogues || []) {
    const lines = Array.isArray(item.lines) && item.lines.length
      ? item.lines
      : [item]

    for (const line of lines) {
      const example = normalizeLessonExample(line)
      rows.push({
        contentType: 'dialogue',
        entry: {
          id: line.id || item.id || `${lessonId}:dialogue:${rows.length}`,
          lessonId,
          hanzi: example.zh,
          pinyin: example.pinyin,
          meaningVi: example.vi,
          wordType: 'sentence',
          examples: [],
          source: 'official_firestore',
          sourceMeta: 'loaded_dialogue_line',
          lessonStatus: 'published',
        },
      })
    }
  }

  return rows.filter((row) => row.entry.hanzi || row.entry.meaningVi)
}

function lessonEntryKeys(entry = {}) {
  const accented = [entry.meaningVi, ...(entry.aliasesVi || [])]
    .map(normalizeLookupText)
    .filter(Boolean)
  const noTone = [...accented, ...(entry.aliasesNoTone || [])]
    .map(normalizePandaNoToneText)
    .filter(Boolean)
  const hanzi = [entry.hanzi, entry.traditional]
    .map(normalizeChineseText)
    .filter(Boolean)
  const pinyin = [entry.pinyin]
    .map(normalizePinyinLookupText)
    .filter(Boolean)

  return {
    accented: [...new Set(accented)],
    noTone: [...new Set(noTone)],
    hanzi: [...new Set(hanzi)],
    pinyin: [...new Set(pinyin)],
  }
}

/**
 * Exact trusted lookup over lesson content already loaded by the learner UI.
 * This is intentionally exact-only: fuzzy lesson matches must never shadow a
 * user query or prevent the external AI fallback from running.
 */
export function findLoadedLessonContent(text, lessons = [], { limit = 10 } = {}) {
  const raw = String(text || '').trim()
  if (!raw) return []

  const accented = normalizeLookupText(raw)
  const noTone = normalizePandaNoToneText(raw)
  const hanzi = normalizeChineseText(raw)
  const pinyin = normalizePinyinLookupText(raw)
  const containsChinese = /[\u3400-\u9fff\uf900-\ufaff]/u.test(raw)
  const noToneInput = !containsChinese && Boolean(accented) && accented === noTone
  const matches = []

  for (const lesson of lessons || []) {
    for (const row of lessonContentRows(lesson)) {
      const keys = lessonEntryKeys(row.entry)
      let matchedField = ''

      if (containsChinese && hanzi && keys.hanzi.includes(hanzi)) matchedField = 'hanzi'
      else if (!noToneInput && accented && keys.accented.includes(accented)) matchedField = 'meaningVi'
      else if (noTone && keys.noTone.includes(noTone)) matchedField = 'meaningViNoTone'
      else if (pinyin && keys.pinyin.includes(pinyin)) matchedField = 'pinyin'

      if (!matchedField) continue
      matches.push({
        ...row,
        matchType: `exact_${row.contentType}`,
        matchedField,
        score: 1,
      })
    }
  }

  const unique = new Map()
  for (const match of matches) {
    const key = semanticKey(match.entry)
    if (!unique.has(key)) unique.set(key, match)
  }

  return [...unique.values()].slice(0, Math.max(1, Number(limit || 10)))
}

export function findUnifiedVocabularyByAccentedVietnamese(keyword) {
  return dedupeTrustedVocabulary([
    ...findCuratedVocabularyByAccentedVietnamese(keyword),
    ...findVocabularyByAccentedVietnamese(keyword),
  ])
}

export function findUnifiedVocabularyByNoToneVietnamese(keyword) {
  return dedupeTrustedVocabulary([
    ...findCuratedVocabularyByNoToneVietnamese(keyword),
    ...findVocabularyByNoToneVietnamese(keyword),
  ])
}

export function findUnifiedVocabularyByVietnamese(keyword) {
  const accented = normalizePandaAccentedText(keyword)
  const noTone = normalizePandaNoToneText(keyword)
  if (!accented && !noTone) return []

  const accentedMatches = findUnifiedVocabularyByAccentedVietnamese(accented)
  const isNoToneInput = Boolean(accented) && accented === noTone

  if (!isNoToneInput && accentedMatches.length) return accentedMatches
  return findUnifiedVocabularyByNoToneVietnamese(noTone)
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

function buildMatch(entry, { matchType, score = 1, matchedField, source = null } = {}) {
  return {
    entry,
    matchType,
    score,
    matchedField,
    source: source || (entry.source === 'manual_curated' ? 'curated' : 'generated'),
  }
}

function buildClarificationCandidate(entry, match = {}) {
  return {
    entry,
    id: entry.id,
    label: entry.meaningVi || entry.hanzi || entry.id,
    hanzi: entry.hanzi || '',
    traditional: entry.traditional || '',
    pinyin: entry.pinyin || '',
    meaningVi: entry.meaningVi || '',
    source: match.source || (entry.source === 'manual_curated' ? 'curated' : 'generated'),
    matchType: match.matchType || 'exact_no_tone',
  }
}

function normalizeLookupInput(input) {
  if (input && typeof input === 'object') {
    const accented = normalizePandaAccentedText(
      input.phraseCandidate
      || input.normalizedAccented
      || input.displayQuery
      || input.rawQuery
      || '',
    )
    const noTone = normalizePandaNoToneText(
      input.phraseCandidateNoTone
      || input.normalizedNoTone
      || accented,
    )

    return {
      accented,
      noTone,
      isNoToneInput: typeof input.isNoToneInput === 'boolean'
        ? input.isNoToneInput
        : Boolean(accented) && accented === noTone,
      canonicalQuery: input,
    }
  }

  const accented = normalizePandaAccentedText(input)
  const noTone = normalizePandaNoToneText(input)
  return {
    accented,
    noTone,
    isNoToneInput: Boolean(accented) && accented === noTone,
    canonicalQuery: null,
  }
}

function structuredResult(status, extra = {}) {
  return {
    status,
    match: null,
    candidates: [],
    ...extra,
  }
}

export function resolveTrustedVietnameseVocabularyMatch(input, { allowFuzzy = false } = {}) {
  const query = normalizeLookupInput(input)
  if (!query.accented && !query.noTone) {
    return structuredResult(TRUSTED_LOOKUP_STATUSES.NOT_FOUND)
  }

  if (!query.isNoToneInput) {
    const accentedCandidates = findUnifiedVocabularyByAccentedVietnamese(query.accented)

    if (accentedCandidates.length === 1) {
      const match = buildMatch(accentedCandidates[0], {
        matchType: 'exact_accented',
        matchedField: 'meaning_or_alias_accented',
      })
      return structuredResult(TRUSTED_LOOKUP_STATUSES.MATCHED, { match })
    }

    if (accentedCandidates.length > 1) {
      return structuredResult(TRUSTED_LOOKUP_STATUSES.CLARIFY, {
        reason: 'accented_collision',
        candidates: accentedCandidates.map((entry) => buildClarificationCandidate(entry, {
          matchType: 'exact_accented',
        })),
      })
    }
  }

  const noToneCandidates = findUnifiedVocabularyByNoToneVietnamese(query.noTone)

  if (noToneCandidates.length === 1) {
    const match = buildMatch(noToneCandidates[0], {
      matchType: 'exact_no_tone',
      matchedField: 'meaning_or_alias_no_tone',
    })
    return structuredResult(TRUSTED_LOOKUP_STATUSES.MATCHED, { match })
  }

  if (noToneCandidates.length > 1) {
    return structuredResult(TRUSTED_LOOKUP_STATUSES.CLARIFY, {
      reason: 'no_tone_collision',
      candidates: noToneCandidates.map((entry) => buildClarificationCandidate(entry, {
        matchType: 'exact_no_tone',
      })),
    })
  }

  if (!allowFuzzy || query.isNoToneInput) {
    return structuredResult(TRUSTED_LOOKUP_STATUSES.NOT_FOUND)
  }

  const queryTokens = tokenizePandaText(query.noTone)
  if (queryTokens.length < 1 || queryTokens.length > 3 || query.noTone.length < 4) {
    return structuredResult(TRUSTED_LOOKUP_STATUSES.NOT_FOUND)
  }

  const candidates = []
  const index = getPandaKnowledgeIndex()
  for (const [candidateKey, items] of index.vocabularyByViNoTone.entries()) {
    const candidateTokens = tokenizePandaText(candidateKey)
    if (candidateTokens.length !== queryTokens.length || candidateKey.length < 4) continue

    const score = matchScore(query.noTone, candidateKey)
    if (score < 0.92) continue

    for (const entry of items) {
      if (!candidates.some((candidate) => candidate.entry.id === entry.id)) {
        candidates.push(buildMatch(entry, {
          matchType: 'fuzzy',
          score,
          matchedField: 'meaning_or_alias_no_tone',
          source: 'generated',
        }))
      }
    }
  }

  candidates.sort((left, right) => (
    right.score - left.score
    || String(left.entry.id).localeCompare(String(right.entry.id))
  ))

  if (!candidates.length) return structuredResult(TRUSTED_LOOKUP_STATUSES.NOT_FOUND)

  if (candidates.length > 1 && candidates[0].score - candidates[1].score < 0.08) {
    return structuredResult(TRUSTED_LOOKUP_STATUSES.NOT_FOUND)
  }

  return structuredResult(TRUSTED_LOOKUP_STATUSES.MATCHED, {
    match: candidates[0],
  })
}

export function getAllTrustedVocabulary() {
  return dedupeTrustedVocabulary([
    ...getCuratedVocabulary(),
    ...PANDA_INTERNAL_KNOWLEDGE.vocabulary,
  ])
}
