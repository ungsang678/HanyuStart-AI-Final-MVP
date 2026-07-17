export const VOCABULARY_VALIDATOR_VERSION = 3

export const VOCABULARY_VALIDATION_OUTCOMES = Object.freeze({
  VALID: 'valid',
  REQUIRES_REVIEW: 'requires_review',
  REJECTED: 'rejected',
})

export const VOCABULARY_VALIDATION_MODES = Object.freeze({
  AI_RUNTIME: 'ai_runtime',
  LEARNER: 'learner',
  DRAFT: 'draft',
  PUBLISH: 'publish',
})

export const VOCABULARY_VALIDATION_REASONS = Object.freeze({
  INVALID_SCHEMA: 'invalid_schema',
  INVALID_HANZI: 'invalid_hanzi',
  INVALID_PINYIN: 'invalid_pinyin',
  INVALID_DIRECTION: 'invalid_direction',
  AMBIGUOUS_ALIAS: 'ambiguous_alias',
  QUERY_MISMATCH: 'query_mismatch',
  HEADWORD_MISMATCH: 'headword_mismatch',
  REVERSE_LOOKUP_MISMATCH: 'reverse_lookup_mismatch',
  PINYIN_ALIGNMENT_MISMATCH: 'pinyin_alignment_mismatch',
  EXAMPLE_TARGET_MISSING: 'example_target_missing',
  EXAMPLE_PINYIN_MISMATCH: 'example_pinyin_mismatch',
  EXAMPLE_MEANING_MISMATCH: 'example_meaning_mismatch',
  EXAMPLE_INVALID_REMOVED: 'example_invalid_removed',
  EXAMPLES_MISSING: 'examples_missing',
  DUPLICATE_EXAMPLES: 'duplicate_examples',
  LOW_CONFIDENCE: 'low_confidence',
  TRUSTED_EVIDENCE_MISSING: 'trusted_evidence_missing',
  REQUIRES_REVIEW: 'requires_review',
})

const VALID_DIRECTIONS = new Set(['vi_to_zh', 'zh_to_vi'])
const VALID_WORD_TYPES = new Set([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrase',
  'other',
  'word',
])
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low'])

const WORD_TYPE_ALIASES = new Map([
  ['noun', 'noun'],
  ['n', 'noun'],
  ['danh tu', 'noun'],
  ['verb', 'verb'],
  ['v', 'verb'],
  ['dong tu', 'verb'],
  ['adjective', 'adjective'],
  ['adj', 'adjective'],
  ['tinh tu', 'adjective'],
  ['adverb', 'adverb'],
  ['adv', 'adverb'],
  ['trang tu', 'adverb'],
  ['phrase', 'phrase'],
  ['cum tu', 'phrase'],
  ['word', 'word'],
  ['tu', 'word'],
  ['other', 'other'],
  ['khac', 'other'],
])

const AI_RUNTIME_NON_BLOCKING_WARNINGS = new Set([
  VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING,
  VOCABULARY_VALIDATION_REASONS.EXAMPLE_INVALID_REMOVED,
  VOCABULARY_VALIDATION_REASONS.EXAMPLES_MISSING,
  VOCABULARY_VALIDATION_REASONS.EXAMPLE_TARGET_MISSING,
  VOCABULARY_VALIDATION_REASONS.EXAMPLE_PINYIN_MISMATCH,
  VOCABULARY_VALIDATION_REASONS.EXAMPLE_MEANING_MISMATCH,
  VOCABULARY_VALIDATION_REASONS.DUPLICATE_EXAMPLES,
])

const PINYIN_RE = /^[\p{Script=Latin}\p{M}\s'.’·-]+$/u
const PINYIN_VOWEL_RE = /[aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i
const HANZI_RE = /[\u3400-\u9fff\uf900-\ufaff]/u
const CONTROL_RE = /[\u0000-\u001f\u007f]/g

function cleanString(value, maxLength = 240) {
  return typeof value === 'string'
    ? value
      .normalize('NFC')
      .replace(CONTROL_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLength)
    : ''
}

function normalizeWordType(value = '') {
  const key = normalizeVietnameseNoTone(cleanString(value, 40))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return WORD_TYPE_ALIASES.get(key) || 'other'
}

function normalizeConfidence(value = '') {
  const normalized = cleanString(value, 20).toLowerCase()
  return VALID_CONFIDENCE.has(normalized) ? normalized : 'medium'
}

export function normalizeVietnameseAccented(value = '') {
  return cleanString(value, 500)
    .toLowerCase()
    .replace(/[“”‘’]/g, '"')
    .replace(/[，。！？、；：,.!?;:()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeVietnameseNoTone(value = '') {
  return normalizeVietnameseAccented(value)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .normalize('NFC')
}

export function normalizeChineseHeadword(value = '') {
  return cleanString(value, 160)
    .replace(/[\s，。！？、；：,.!?;:()[\]{}"'“”‘’]/g, '')
    .trim()
}

export function normalizePinyin(value = '') {
  return cleanString(value, 240)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ü/giu, 'v')
    .toLowerCase()
    .replace(/[^a-zv]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function containsHanzi(value = '') {
  return HANZI_RE.test(String(value || ''))
}

function isPinyinLike(value = '') {
  const text = cleanString(value, 180)
  if (!text || containsHanzi(text) || /\d/.test(text)) return false
  if (!PINYIN_RE.test(text) || !PINYIN_VOWEL_RE.test(text)) return false
  const noTone = normalizeVietnameseNoTone(text)
  return !/\b(toi|ban|minh|nghia|sua|dau|tra|la|tieng|trung)\b/i.test(noTone)
}

function uniqueStrings(values = []) {
  return [...new Set(values.filter(Boolean))]
}

function createTrustedRecord({
  hanzi,
  traditional = '',
  pinyin,
  meaningVi,
  aliasesVi = [],
  aliasesNoTone = [],
}) {
  const accentedAliases = uniqueStrings([
    meaningVi,
    ...aliasesVi,
  ].map(normalizeVietnameseAccented))

  const noToneAliases = uniqueStrings([
    ...aliasesNoTone,
    ...accentedAliases,
  ].map(normalizeVietnameseNoTone))

  return Object.freeze({
    hanzi: normalizeChineseHeadword(hanzi),
    traditional: normalizeChineseHeadword(traditional),
    pinyin: cleanString(pinyin, 120),
    pinyinKey: normalizePinyin(pinyin),
    meaningVi: normalizeVietnameseAccented(meaningVi),
    aliasesVi: accentedAliases,
    aliasesNoTone: noToneAliases,
  })
}

export const DEFAULT_TRUSTED_VOCABULARY = Object.freeze([
  createTrustedRecord({
    hanzi: '草莓',
    pinyin: 'cǎoméi',
    meaningVi: 'dâu tây',
    aliasesVi: ['quả dâu tây'],
    aliasesNoTone: ['dau tay', 'qua dau tay'],
  }),
  createTrustedRecord({
    hanzi: '手疼',
    pinyin: 'shǒu téng',
    meaningVi: 'đau tay',
    aliasesVi: ['bị đau tay'],
    aliasesNoTone: ['dau tay', 'bi dau tay'],
  }),
  createTrustedRecord({
    hanzi: '手',
    pinyin: 'shǒu',
    meaningVi: 'tay',
    aliasesVi: ['bàn tay'],
    aliasesNoTone: ['tay', 'ban tay'],
  }),
  createTrustedRecord({
    hanzi: '豆浆',
    traditional: '豆漿',
    pinyin: 'dòujiāng',
    meaningVi: 'sữa đậu nành',
    aliasesNoTone: ['sua dau nanh'],
  }),
  createTrustedRecord({
    hanzi: '豆腐',
    pinyin: 'dòufu',
    meaningVi: 'đậu hũ',
    aliasesVi: ['đậu phụ', 'tàu hũ'],
    aliasesNoTone: ['dau hu', 'dau phu', 'tau hu'],
  }),
  createTrustedRecord({
    hanzi: '炸豆腐',
    pinyin: 'zhá dòufu',
    meaningVi: 'đậu hũ chiên',
    aliasesVi: ['đậu phụ chiên', 'đậu phụ rán'],
    aliasesNoTone: ['dau hu chien', 'dau phu chien', 'dau phu ran'],
  }),
  createTrustedRecord({
    hanzi: '太阳',
    traditional: '太陽',
    pinyin: 'tàiyáng',
    meaningVi: 'mặt trời',
    aliasesNoTone: ['mat troi'],
  }),
  createTrustedRecord({
    hanzi: '前天',
    pinyin: 'qiántiān',
    meaningVi: 'hôm kia',
    aliasesNoTone: ['hom kia'],
  }),
  createTrustedRecord({
    hanzi: '下雨',
    pinyin: 'xiàyǔ',
    meaningVi: 'trời mưa',
    aliasesVi: ['có mưa'],
    aliasesNoTone: ['troi mua', 'co mua'],
  }),
  createTrustedRecord({
    hanzi: '西瓜',
    pinyin: 'xīguā',
    meaningVi: 'dưa hấu',
    aliasesNoTone: ['dua hau'],
  }),
  createTrustedRecord({
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    meaningVi: 'xin chào',
    aliasesVi: ['chào'],
    aliasesNoTone: ['xin chao', 'chao'],
  }),
])

function buildTrustedIndexes(records = DEFAULT_TRUSTED_VOCABULARY) {
  const byHanzi = new Map()
  const byAccented = new Map()
  const byNoTone = new Map()

  const add = (map, key, record) => {
    if (!key) return
    const current = map.get(key) || []
    if (!current.some((item) => item.hanzi === record.hanzi && item.meaningVi === record.meaningVi)) {
      current.push(record)
    }
    map.set(key, current)
  }

  for (const record of records) {
    add(byHanzi, record.hanzi, record)
    add(byHanzi, record.traditional, record)
    for (const alias of record.aliasesVi || []) add(byAccented, alias, record)
    for (const alias of record.aliasesNoTone || []) add(byNoTone, alias, record)
  }

  return { byHanzi, byAccented, byNoTone }
}

const DEFAULT_INDEXES = buildTrustedIndexes(DEFAULT_TRUSTED_VOCABULARY)

function normalizeCanonicalQuery(input = {}) {
  if (typeof input === 'string') {
    const accented = normalizeVietnameseAccented(input)
    const noTone = normalizeVietnameseNoTone(input)
    const hasChinese = containsHanzi(input)
    const phraseCandidate = hasChinese
      ? normalizeChineseHeadword(input)
      : accented

    return {
      schemaVersion: 2,
      rawQuery: input,
      displayQuery: cleanString(input, 500),
      phraseCandidate,
      phraseCandidateNoTone: hasChinese ? phraseCandidate : noTone,
      normalizedAccented: accented,
      normalizedNoTone: noTone,
      direction: hasChinese ? 'zh_to_vi' : 'vi_to_zh',
      isNoToneInput: !hasChinese && Boolean(accented) && accented === noTone,
      queryHash: null,
    }
  }

  const rawQuery = cleanString(
    input.rawQuery || input.displayQuery || input.phraseCandidate || '',
    500,
  )
  const hasChinese = containsHanzi(input.phraseCandidate || rawQuery)
  const phraseCandidate = hasChinese
    ? normalizeChineseHeadword(input.phraseCandidate || rawQuery)
    : normalizeVietnameseAccented(input.phraseCandidate || input.normalizedAccented || rawQuery)
  const noTone = hasChinese
    ? phraseCandidate
    : normalizeVietnameseNoTone(input.phraseCandidateNoTone || input.normalizedNoTone || phraseCandidate)

  return {
    schemaVersion: Number(input.schemaVersion || 2),
    rawQuery,
    displayQuery: cleanString(input.displayQuery || rawQuery, 500),
    phraseCandidate,
    phraseCandidateNoTone: noTone,
    normalizedAccented: normalizeVietnameseAccented(input.normalizedAccented || phraseCandidate),
    normalizedNoTone: normalizeVietnameseNoTone(input.normalizedNoTone || noTone),
    direction: input.direction || (hasChinese ? 'zh_to_vi' : 'vi_to_zh'),
    isNoToneInput: typeof input.isNoToneInput === 'boolean'
      ? input.isNoToneInput
      : (!hasChinese && Boolean(phraseCandidate) && phraseCandidate === noTone),
    queryHash: cleanString(input.queryHash || '', 160) || null,
  }
}

function normalizeExample(example = {}) {
  if (!example || typeof example !== 'object' || Array.isArray(example)) return null
  const zh = cleanString(example.zh || example.hanzi, 160)
  const pinyin = cleanString(example.pinyin, 180)
  const vi = cleanString(example.vi || example.meaningVi, 180)
  if (!zh && !pinyin && !vi) return null
  return { zh, pinyin, vi }
}

function getField(value = {}, aliases = []) {
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(value, alias)) return value[alias]
  }
  return undefined
}

export function sanitizeVocabularyCandidate(raw) {
  // FIX VALIDATION-422-01:
  // Chấp nhận candidate đã được Worker sanitize hoặc một wrapper an toàn.
  // Không giữ raw provider output và không copy field lạ ra learner payload.
  const wrappedValue = raw?.data
    ?? raw?.candidate
    ?? raw?.response
    ?? raw?.result
    ?? raw
  const value = wrappedValue
    && typeof wrappedValue === 'object'
    && !Array.isArray(wrappedValue)
    ? wrappedValue
    : null

  if (!value) return null

  const hanzi = cleanString(getField(value, [
    'hanzi',
    'chinese',
    'chineseWord',
    'headword',
    'word',
  ]), 80)
  const pinyin = cleanString(getField(value, [
    'pinyin',
    'romanization',
    'pronunciation',
  ]), 120)
  const meaningVi = cleanString(getField(value, [
    'meaningVi',
    'vietnameseMeaning',
    'translationVi',
    'meaning',
    'translation',
  ]), 240)
  const wordType = normalizeWordType(
    getField(value, ['wordType', 'partOfSpeech', 'pos']) || 'other',
  )
  const suggestedTopicId = cleanString(value.suggestedTopicId || 'other', 80) || 'other'
  const suggestedLessonId = cleanString(value.suggestedLessonId || '', 120) || null
  const confidence = normalizeConfidence(value.confidence || 'medium')
  const rawExamples = Array.isArray(value.examples)
    ? value.examples
    : (value.example && typeof value.example === 'object' ? [value.example] : [])

  return {
    hanzi,
    pinyin,
    meaningVi,
    wordType,
    partOfSpeech: wordType,
    suggestedTopicId,
    suggestedLessonId,
    confidence,
    examples: rawExamples
      .map(normalizeExample)
      .filter(Boolean)
      .slice(0, 2),
  }
}

function phraseContains(haystack = '', needle = '') {
  const left = ` ${normalizeVietnameseNoTone(haystack)} `
  const right = normalizeVietnameseNoTone(needle)
  return Boolean(right) && left.includes(` ${right} `)
}

function vietnameseMeaningMatchesQuery(meaningVi = '', canonicalQuery = {}) {
  if (canonicalQuery.direction !== 'vi_to_zh') return true

  const query = canonicalQuery.phraseCandidate || canonicalQuery.displayQuery || ''
  if (!normalizeVietnameseNoTone(query)) return false

  return phraseContains(meaningVi, query)
    || phraseContains(query, meaningVi)
}

function recordsForQuery(canonicalQuery, indexes, supplied = []) {
  if (supplied.length) return supplied
  if (canonicalQuery.direction === 'zh_to_vi') {
    return indexes.byHanzi.get(normalizeChineseHeadword(canonicalQuery.phraseCandidate)) || []
  }
  if (!canonicalQuery.isNoToneInput) {
    const exact = indexes.byAccented.get(normalizeVietnameseAccented(canonicalQuery.phraseCandidate)) || []
    if (exact.length) return exact
  }
  return indexes.byNoTone.get(normalizeVietnameseNoTone(canonicalQuery.phraseCandidateNoTone || canonicalQuery.phraseCandidate)) || []
}

function recordForReturnedHanzi(data, indexes, supplied = null) {
  if (supplied) return supplied
  return (indexes.byHanzi.get(normalizeChineseHeadword(data.hanzi)) || [])[0] || null
}

function evaluateExamples(data, approvedMeaning, {
  validationMode = VOCABULARY_VALIDATION_MODES.LEARNER,
  requireMeaningMatch = true,
  allowFlexibleTargetAlignment = false,
} = {}) {
  const errors = []
  const warnings = []
  const acceptedExamples = []
  const seen = new Set()
  const isAiRuntime = validationMode === VOCABULARY_VALIDATION_MODES.AI_RUNTIME
  const isDraftReview = validationMode === VOCABULARY_VALIDATION_MODES.DRAFT
  const canRetainForReview = isAiRuntime || isDraftReview
  const targetHanzi = normalizeChineseHeadword(data.hanzi)
  const targetPinyin = normalizePinyin(data.pinyin)

  // Ví dụ là dữ liệu bổ trợ. Thiếu ví dụ cần được hiển thị để admin
  // cân nhắc, nhưng không được biến một headword hợp lệ thành invalid_schema.
  // Draft vẫn ở requires_review; publish mode cho phép quyết định của admin.
  if (!data.examples.length) {
    warnings.push(VOCABULARY_VALIDATION_REASONS.EXAMPLES_MISSING)
    return { errors, warnings, examples: [] }
  }

  for (const example of data.examples) {
    const exampleReasons = []

    if (!containsHanzi(example.zh) || !isPinyinLike(example.pinyin) || !example.vi) {
      if (canRetainForReview) {
        warnings.push(VOCABULARY_VALIDATION_REASONS.EXAMPLE_INVALID_REMOVED)
        continue
      }
      errors.push(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA)
      continue
    }

    const exampleHanzi = normalizeChineseHeadword(example.zh)
    const targetHanziCharacters = [...new Set([...targetHanzi])]
    const flexibleHanziMatch = allowFlexibleTargetAlignment
      && targetHanziCharacters.length > 0
      && targetHanziCharacters.every((character) => exampleHanzi.includes(character))

    if (!exampleHanzi.includes(targetHanzi) && !flexibleHanziMatch) {
      exampleReasons.push(VOCABULARY_VALIDATION_REASONS.EXAMPLE_TARGET_MISSING)
    }

    const examplePinyin = normalizePinyin(example.pinyin)
    const targetPinyinTokens = targetPinyin.split(/\s+/u).filter(Boolean)
    const flexiblePinyinMatch = allowFlexibleTargetAlignment
      && targetPinyinTokens.length > 0
      && targetPinyinTokens.every((token) => (
        ` ${examplePinyin} `.includes(` ${token} `)
      ))

    if (
      targetPinyin
      && examplePinyin
      && !examplePinyin.includes(targetPinyin)
      && !flexiblePinyinMatch
    ) {
      exampleReasons.push(VOCABULARY_VALIDATION_REASONS.EXAMPLE_PINYIN_MISMATCH)
    }

    if (
      requireMeaningMatch
      && approvedMeaning
      && !phraseContains(example.vi, approvedMeaning)
    ) {
      exampleReasons.push(VOCABULARY_VALIDATION_REASONS.EXAMPLE_MEANING_MISMATCH)
    }

    const duplicateKey = `${normalizeChineseHeadword(example.zh)}|${normalizeVietnameseNoTone(example.vi)}`
    if (seen.has(duplicateKey)) {
      exampleReasons.push(VOCABULARY_VALIDATION_REASONS.DUPLICATE_EXAMPLES)
    }

    if (exampleReasons.length) {
      if (canRetainForReview) {
        // Runtime và draft đều giữ headword hợp lệ để admin xem xét.
        // Example lỗi bị loại riêng và chuyển thành warning, không làm mất draft.
        warnings.push(...exampleReasons)
        continue
      }
      errors.push(...exampleReasons)
    }

    seen.add(duplicateKey)
    acceptedExamples.push(example)
  }

  return {
    errors,
    warnings,
    examples: acceptedExamples.slice(0, 2),
  }
}

function uniqueReasons(values = []) {
  return [...new Set(values.filter(Boolean))]
}

export function validateVocabularyCandidateCore(raw, {
  canonicalQuery = null,
  query = '',
  validationMode = 'learner',
  trustedRecords = DEFAULT_TRUSTED_VOCABULARY,
  trustedQueryCandidates = [],
  trustedReturnedHanzi = null,
} = {}) {
  const queryContext = normalizeCanonicalQuery(canonicalQuery || query)
  let data = sanitizeVocabularyCandidate(raw)
  const hardErrors = []
  const warnings = []
  const isAiRuntime = validationMode === VOCABULARY_VALIDATION_MODES.AI_RUNTIME
  const isLearnerValidation = validationMode === VOCABULARY_VALIDATION_MODES.LEARNER
  const isDraftValidation = validationMode === VOCABULARY_VALIDATION_MODES.DRAFT

  const indexes = trustedRecords === DEFAULT_TRUSTED_VOCABULARY
    ? DEFAULT_INDEXES
    : buildTrustedIndexes(trustedRecords)

  if (!data || !data.hanzi || !data.pinyin || !data.meaningVi || !data.wordType) {
    hardErrors.push(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA)
  }

  if (data && (!containsHanzi(data.hanzi) || !normalizeChineseHeadword(data.hanzi))) {
    hardErrors.push(VOCABULARY_VALIDATION_REASONS.INVALID_HANZI)
  }

  if (data && !isPinyinLike(data.pinyin)) {
    hardErrors.push(VOCABULARY_VALIDATION_REASONS.INVALID_PINYIN)
  }

  if (data && !VALID_WORD_TYPES.has(data.wordType)) {
    hardErrors.push(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA)
  }

  if (!VALID_DIRECTIONS.has(queryContext.direction)) {
    hardErrors.push(VOCABULARY_VALIDATION_REASONS.INVALID_DIRECTION)
  }

  if (data && !hardErrors.includes(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA)) {
    const queryCandidates = recordsForQuery(queryContext, indexes, trustedQueryCandidates)
    const returnedRecord = recordForReturnedHanzi(data, indexes, trustedReturnedHanzi)
    const returnedHanzi = normalizeChineseHeadword(data.hanzi)
    const meaningAccented = normalizeVietnameseAccented(data.meaningVi)
    const meaningNoTone = normalizeVietnameseNoTone(data.meaningVi)

    if (queryContext.direction === 'zh_to_vi') {
      const requestedHanzi = normalizeChineseHeadword(queryContext.phraseCandidate)
      if (!requestedHanzi || returnedHanzi !== requestedHanzi) {
        hardErrors.push(VOCABULARY_VALIDATION_REASONS.HEADWORD_MISMATCH)
      }
    }

    if (queryContext.direction === 'vi_to_zh') {
      if (queryContext.isNoToneInput && queryCandidates.length > 1) {
        hardErrors.push(VOCABULARY_VALIDATION_REASONS.AMBIGUOUS_ALIAS)
      }

      if (queryCandidates.length > 0) {
        const expectedHanzi = new Set(
          queryCandidates
            .flatMap((record) => [record.hanzi, record.traditional])
            .filter(Boolean),
        )
        if (!expectedHanzi.has(returnedHanzi)) {
          hardErrors.push(VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH)
        }
      }
    }

    if (returnedRecord) {
      const approvedAliases = new Set([
        returnedRecord.meaningVi,
        ...(returnedRecord.aliasesVi || []),
      ].map(normalizeVietnameseAccented))
      const approvedNoTone = new Set([
        ...(returnedRecord.aliasesNoTone || []),
        ...approvedAliases,
      ].map(normalizeVietnameseNoTone))

      if (!approvedAliases.has(meaningAccented) && !approvedNoTone.has(meaningNoTone)) {
        hardErrors.push(VOCABULARY_VALIDATION_REASONS.REVERSE_LOOKUP_MISMATCH)
      }

      if (normalizePinyin(data.pinyin) !== returnedRecord.pinyinKey) {
        hardErrors.push(VOCABULARY_VALIDATION_REASONS.PINYIN_ALIGNMENT_MISMATCH)
      }

      if (queryContext.direction === 'vi_to_zh') {
        const queryAccented = normalizeVietnameseAccented(queryContext.phraseCandidate)
        const queryNoTone = normalizeVietnameseNoTone(
          queryContext.phraseCandidateNoTone || queryContext.phraseCandidate,
        )
        if (!approvedAliases.has(queryAccented) && !approvedNoTone.has(queryNoTone)) {
          hardErrors.push(VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH)
        }
      }
    } else {
      warnings.push(VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING)

      // Không có trusted record thì literal string matching không đủ mạnh để
      // kết luận candidate sai. Learner legacy mode vẫn giữ gate cũ; draft chỉ
      // ghi warning để admin kiểm duyệt, còn publish tin quyết định của admin.
      const untrustedMeaningMismatch = queryContext.direction === 'vi_to_zh'
        && !vietnameseMeaningMatchesQuery(data.meaningVi, queryContext)

      if (untrustedMeaningMismatch && isLearnerValidation) {
        hardErrors.push(VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH)
      } else if (untrustedMeaningMismatch && isDraftValidation) {
        warnings.push(VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH)
      }
    }

    const approvedMeaning = returnedRecord?.meaningVi
      || (queryContext.direction === 'vi_to_zh' ? queryContext.phraseCandidate : data.meaningVi)
    const exampleEvaluation = evaluateExamples(data, approvedMeaning, {
      validationMode,
      // Candidate chưa có trusted record có thể dùng paraphrase tự nhiên.
      // Learner mode vẫn strict; draft giữ warning; publish dựa vào admin review.
      requireMeaningMatch: Boolean(returnedRecord) || isLearnerValidation,
      allowFlexibleTargetAlignment: !returnedRecord && (
        isAiRuntime
        || isDraftValidation
        || validationMode === VOCABULARY_VALIDATION_MODES.PUBLISH
      ),
    })
    hardErrors.push(...exampleEvaluation.errors)
    warnings.push(...exampleEvaluation.warnings)
    data = {
      ...data,
      examples: exampleEvaluation.examples,
    }

    if (String(data.confidence).toLowerCase() === 'low') {
      warnings.push(VOCABULARY_VALIDATION_REASONS.LOW_CONFIDENCE)
    }
  }

  const errors = uniqueReasons(hardErrors)
  const reviewWarnings = uniqueReasons(warnings)
  const schemaValid = Boolean(data)
    && !errors.includes(VOCABULARY_VALIDATION_REASONS.INVALID_SCHEMA)
  const autoChecksPassed = errors.length === 0
  const publishCanTrustHumanReview = validationMode === VOCABULARY_VALIDATION_MODES.PUBLISH
  // FIX VALIDATION-422-04:
  // ai_runtime chỉ chuyển sang requires_review với warning thật sự ảnh hưởng
  // candidate chính (ví dụ low_confidence). Warning về trusted evidence hoặc
  // example đã bị loại không được biến thành safe_fallback.
  const blockingWarnings = isAiRuntime
    ? reviewWarnings.filter((reason) => (
      !AI_RUNTIME_NON_BLOCKING_WARNINGS.has(reason)
    ))
    : reviewWarnings
  const semanticReviewRequired = autoChecksPassed
    && blockingWarnings.length > 0
    && !publishCanTrustHumanReview

  const status = errors.length
    ? VOCABULARY_VALIDATION_OUTCOMES.REJECTED
    : semanticReviewRequired
      ? VOCABULARY_VALIDATION_OUTCOMES.REQUIRES_REVIEW
      : VOCABULARY_VALIDATION_OUTCOMES.VALID

  const acceptedForLearner = status === VOCABULARY_VALIDATION_OUTCOMES.VALID
  const eligibleForDraft = errors.length === 0
  const verificationLevel = errors.length
    ? 'rejected'
    : semanticReviewRequired
      ? 'review_required'
      : reviewWarnings.includes(VOCABULARY_VALIDATION_REASONS.TRUSTED_EVIDENCE_MISSING)
        ? 'ai_generated'
        : 'trusted'
  const outcomeReasons = status === VOCABULARY_VALIDATION_OUTCOMES.REQUIRES_REVIEW
    ? [VOCABULARY_VALIDATION_REASONS.REQUIRES_REVIEW]
    : []

  return {
    accepted: acceptedForLearner,
    acceptedForLearner,
    eligibleForDraft,
    data,
    validation: {
      validatorVersion: VOCABULARY_VALIDATOR_VERSION,
      status,
      errors,
      warnings: reviewWarnings,
      reasonCodes: uniqueReasons([...errors, ...reviewWarnings, ...outcomeReasons]),
      schemaValid,
      autoChecksPassed,
      semanticReviewRequired,
      blockingWarnings,
      verificationLevel,
      queryAligned: !errors.some((reason) => [
        VOCABULARY_VALIDATION_REASONS.QUERY_MISMATCH,
        VOCABULARY_VALIDATION_REASONS.HEADWORD_MISMATCH,
        VOCABULARY_VALIDATION_REASONS.AMBIGUOUS_ALIAS,
      ].includes(reason)),
      reverseLookupAligned: !errors.includes(
        VOCABULARY_VALIDATION_REASONS.REVERSE_LOOKUP_MISMATCH,
      ),
      pinyinAligned: !errors.includes(
        VOCABULARY_VALIDATION_REASONS.PINYIN_ALIGNMENT_MISMATCH,
      ),
      examplesAligned: ![...errors, ...reviewWarnings].some((reason) => [
        VOCABULARY_VALIDATION_REASONS.EXAMPLE_INVALID_REMOVED,
        VOCABULARY_VALIDATION_REASONS.EXAMPLE_TARGET_MISSING,
        VOCABULARY_VALIDATION_REASONS.EXAMPLE_PINYIN_MISMATCH,
        VOCABULARY_VALIDATION_REASONS.EXAMPLE_MEANING_MISMATCH,
        VOCABULARY_VALIDATION_REASONS.DUPLICATE_EXAMPLES,
      ].includes(reason)),
      evidence: {
        direction: queryContext.direction,
        query: queryContext.phraseCandidate,
        queryNoTone: queryContext.phraseCandidateNoTone,
        returnedHanzi: data?.hanzi || '',
        returnedMeaningVi: data?.meaningVi || '',
        trustedMeaningForReturnedHanzi: recordForReturnedHanzi(
          data || {},
          indexes,
          trustedReturnedHanzi,
        )?.meaningVi || null,
        trustedQueryCandidateCount: recordsForQuery(
          queryContext,
          indexes,
          trustedQueryCandidates,
        ).length,
      },
    },
  }
}

export const __test__ = Object.freeze({
  buildTrustedIndexes,
  containsHanzi,
  evaluateExamples,
  isPinyinLike,
  normalizeCanonicalQuery,
  normalizeConfidence,
  normalizeWordType,
  phraseContains,
  vietnameseMeaningMatchesQuery,
})
