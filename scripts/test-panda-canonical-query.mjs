import assert from 'node:assert/strict'

import {
  extractPandaEntities,
  finalizeCanonicalPandaQuery,
} from '../src/services/ai/hanyu-panda/panda-entity-service.js'

import {
  classifyPandaIntent,
  PANDA_INTENTS,
} from '../src/services/ai/hanyu-panda/panda-intent-service.js'

import {
  PANDA_DIRECTIONS,
  PANDA_LANGUAGES,
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_SCRIPTS,
  createPandaCanonicalQueryHash,
} from '../src/services/ai/hanyu-panda/panda-contract.js'

import {
  hasChineseText,
} from '../src/services/ai/hanyu-panda/knowledge/panda-data-normalizer.js'

function buildCanonical(input) {
  const entities =
    extractPandaEntities(input)

  const intentResult =
    classifyPandaIntent(
      input,
      entities,
    )

  const canonicalQuery =
    finalizeCanonicalPandaQuery({
      message: input,
      entities,
      intentResult,
    })

  return {
    entities,
    intentResult,
    canonicalQuery,
  }
}

/**
 * Case 1:
 * Input tiếng Việt có dấu.
 */
const accented =
  buildCanonical('dâu tây')

assert.equal(
  accented.canonicalQuery.schemaVersion,
  PANDA_QUERY_SCHEMA_VERSION,
)

assert.equal(
  accented.canonicalQuery.normalizedAccented,
  'dâu tây',
)

assert.equal(
  accented.canonicalQuery.normalizedNoTone,
  'dau tay',
)

assert.equal(
  accented.canonicalQuery.phraseCandidate,
  'dâu tây',
)

assert.deepEqual(
  accented.canonicalQuery.tokens,
  ['dâu', 'tây'],
)

assert.equal(
  accented.canonicalQuery.intent,
  PANDA_INTENTS.VOCABULARY_LOOKUP,
)

assert.equal(
  accented.canonicalQuery.direction,
  PANDA_DIRECTIONS.VI_TO_ZH,
)

assert.equal(
  accented.canonicalQuery.isNoToneInput,
  false,
)

/**
 * Case 2:
 * Input tiếng Việt không dấu.
 *
 * Không được tự sửa thành "dâu tây".
 */
const noTone =
  buildCanonical('dau tay')

assert.equal(
  noTone.canonicalQuery.normalizedAccented,
  'dau tay',
)

assert.equal(
  noTone.canonicalQuery.normalizedNoTone,
  'dau tay',
)

assert.equal(
  noTone.canonicalQuery.phraseCandidate,
  'dau tay',
)

assert.equal(
  noTone.canonicalQuery.direction,
  PANDA_DIRECTIONS.VI_TO_ZH,
)

assert.equal(
  noTone.canonicalQuery.isNoToneInput,
  true,
)

/**
 * Case 3:
 * Xóa suffix command nhưng giữ phrase.
 */
const suffixCommand =
  buildCanonical(
    'dâu tây tiếng Trung là gì',
  )

assert.equal(
  suffixCommand.canonicalQuery.phraseCandidate,
  'dâu tây',
)

assert.deepEqual(
  suffixCommand.canonicalQuery.tokens,
  ['dâu', 'tây'],
)

assert.equal(
  suffixCommand.canonicalQuery.intent,
  PANDA_INTENTS.VOCABULARY_LOOKUP,
)

assert.equal(
  suffixCommand.canonicalQuery.direction,
  PANDA_DIRECTIONS.VI_TO_ZH,
)

/**
 * Case 4:
 * Xóa prefix command nhưng giữ phrase đầy đủ.
 */
const prefixCommand =
  buildCanonical(
    'tra từ đậu hũ chiên',
  )

assert.equal(
  prefixCommand.canonicalQuery.phraseCandidate,
  'đậu hũ chiên',
)

assert.deepEqual(
  prefixCommand.canonicalQuery.tokens,
  ['đậu', 'hũ', 'chiên'],
)

assert.equal(
  prefixCommand.canonicalQuery.direction,
  PANDA_DIRECTIONS.VI_TO_ZH,
)

/**
 * Case 5:
 * Hanzi lookup.
 */
const hanzi =
  buildCanonical('草莓')

assert.equal(
  hanzi.canonicalQuery.detectedScript,
  PANDA_SCRIPTS.HANZI,
)

assert.equal(
  hanzi.canonicalQuery.detectedLanguage,
  PANDA_LANGUAGES.ZH,
)

assert.equal(
  hanzi.canonicalQuery.phraseCandidate,
  '草莓',
)

assert.equal(
  hanzi.canonicalQuery.direction,
  PANDA_DIRECTIONS.ZH_TO_VI,
)

assert.equal(
  hanzi.canonicalQuery.intent,
  PANDA_INTENTS.VOCABULARY_LOOKUP,
)

/**
 * Case 6:
 * Hanzi kèm command tiếng Việt.
 */
const hanziCommand =
  buildCanonical(
    '草莓 nghĩa là gì',
  )

assert.equal(
  hanziCommand.canonicalQuery.phraseCandidate,
  '草莓',
)

assert.equal(
  hanziCommand.canonicalQuery.direction,
  PANDA_DIRECTIONS.ZH_TO_VI,
)

assert.equal(
  hanziCommand.canonicalQuery.intent,
  PANDA_INTENTS.VOCABULARY_LOOKUP,
)

/**
 * Case 7:
 * Câu tiếng Trung dài phải là translation.
 */
const chineseSentence =
  buildCanonical(
    '我喜欢喝茶 nghĩa là gì',
  )

assert.equal(
  chineseSentence.canonicalQuery.intent,
  PANDA_INTENTS.BASIC_TRANSLATION,
)

assert.equal(
  chineseSentence.canonicalQuery.direction,
  PANDA_DIRECTIONS.ZH_TO_VI,
)

assert.equal(
  chineseSentence.canonicalQuery.phraseCandidate,
  '我喜欢喝茶',
)

/**
 * Case 8:
 * Dịch Việt -> Trung.
 */
const vietnameseTranslation =
  buildCanonical(
    'dịch tôi thích uống trà',
  )

assert.equal(
  vietnameseTranslation.canonicalQuery.intent,
  PANDA_INTENTS.BASIC_TRANSLATION,
)

assert.equal(
  vietnameseTranslation.canonicalQuery.direction,
  PANDA_DIRECTIONS.VI_TO_ZH,
)

assert.equal(
  vietnameseTranslation.canonicalQuery.phraseCandidate,
  'tôi thích uống trà',
)

/**
 * Case 9:
 * Mixed-language không được bị generic Chinese
 * phân loại thành vocabulary.
 */
const mixed =
  buildCanonical(
    '我喜欢an dau hu chien',
  )

assert.equal(
  mixed.canonicalQuery.detectedScript,
  PANDA_SCRIPTS.MIXED,
)

assert.equal(
  mixed.canonicalQuery.detectedLanguage,
  PANDA_LANGUAGES.MIXED,
)

assert.equal(
  mixed.canonicalQuery.intent,
  PANDA_INTENTS.MIXED_LANGUAGE_TRANSLATION,
)

assert.equal(
  mixed.canonicalQuery.direction,
  PANDA_DIRECTIONS.MIXED,
)

/**
 * Case 10:
 * Unicode NFD phải normalize về NFC.
 */
const nfdInput =
  'dâu tây'.normalize('NFD')

const nfd =
  buildCanonical(nfdInput)

assert.equal(
  nfd.canonicalQuery.nfcQuery,
  'dâu tây',
)

assert.equal(
  nfd.canonicalQuery.normalizedAccented,
  'dâu tây',
)

assert.equal(
  nfd.canonicalQuery.phraseCandidate,
  'dâu tây',
)

/**
 * Case 11:
 * Regex Chinese test không được giữ lastIndex.
 */
assert.equal(
  hasChineseText('草莓'),
  true,
)

assert.equal(
  hasChineseText('草莓'),
  true,
)

assert.equal(
  hasChineseText('草莓'),
  true,
)

/**
 * Case 12:
 * Câu dài không được bị coi là short vocabulary
 * do regex split sai.
 */
const longVietnamese =
  buildCanonical(
    'hôm nay tôi muốn học rất nhiều từ mới',
  )

assert.notEqual(
  longVietnamese.intentResult.reason,
  'short_vietnamese_vocabulary_candidate',
)

assert.notEqual(
  longVietnamese.canonicalQuery.intent,
  PANDA_INTENTS.VOCABULARY_LOOKUP,
)

/**
 * Case 13:
 * Query hash phải deterministic.
 */
const repeated =
  buildCanonical('dâu tây')

assert.equal(
  repeated.canonicalQuery.queryHash,
  accented.canonicalQuery.queryHash,
)

assert.match(
  accented.canonicalQuery.queryHash,
  /^q2_[0-9a-f]{8}$/,
)

for (const canonicalQuery of [
  accented.canonicalQuery,
  noTone.canonicalQuery,
  suffixCommand.canonicalQuery,
  prefixCommand.canonicalQuery,
  hanzi.canonicalQuery,
  chineseSentence.canonicalQuery,
  vietnameseTranslation.canonicalQuery,
  mixed.canonicalQuery,
]) {
  assert.equal(
    canonicalQuery.queryHash,
    createPandaCanonicalQueryHash(canonicalQuery),
    `${canonicalQuery.displayQuery}: shared canonical hash must match Stage 1`,
  )
}

for (const [input, expectedNoTone] of [
  ['hôm kia', 'hom kia'],
  ['trời mưa', 'troi mua'],
]) {
  const result = buildCanonical(input)
  assert.equal(result.canonicalQuery.canonicalIntent, 'vocabulary', input)
  assert.equal(result.canonicalQuery.intent, PANDA_INTENTS.VOCABULARY_LOOKUP, input)
  assert.equal(result.canonicalQuery.direction, PANDA_DIRECTIONS.VI_TO_ZH, input)
  assert.equal(result.canonicalQuery.phraseCandidate, input, input)
  assert.equal(result.canonicalQuery.normalizedAccented, input, input)
  assert.equal(result.canonicalQuery.normalizedNoTone, expectedNoTone, input)
  assert.equal(result.canonicalQuery.isNoToneInput, false, input)
}

console.table([
  accented.canonicalQuery,
  noTone.canonicalQuery,
  suffixCommand.canonicalQuery,
  prefixCommand.canonicalQuery,
  hanzi.canonicalQuery,
  chineseSentence.canonicalQuery,
  vietnameseTranslation.canonicalQuery,
  mixed.canonicalQuery,
].map((query) => ({
  input:
    query.displayQuery,

  intent:
    query.intent,

  direction:
    query.direction,

  candidate:
    query.phraseCandidate,

  accented:
    query.normalizedAccented,

  noTone:
    query.normalizedNoTone,

  hash:
    query.queryHash,
})))

console.log(
  'PASS test:panda-canonical-query',
)
