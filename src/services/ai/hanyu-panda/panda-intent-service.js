import {
  hasChineseText,
  isControlledTranslationCandidate,
} from './panda-entity-service.js'

import {
  normalizePandaNoToneText,
} from './knowledge/panda-data-normalizer.js'

import {
  PANDA_DIRECTIONS,
  normalizePandaIntent,
} from './panda-contract.js'

export const PANDA_INTENTS = Object.freeze({
  SMALL_TALK: 'small_talk',
  VOCABULARY_LOOKUP: 'vocabulary_lookup',
  HANZI_LOOKUP: 'hanzi_lookup',
  BASIC_TRANSLATION: 'basic_translation',
  MIXED_LANGUAGE_TRANSLATION:
    'mixed_language_translation',
  GRAMMAR_EXPLANATION:
    'grammar_explanation',
  DIALOGUE_GENERATION:
    'dialogue_generation',
  REVIEW_SUGGESTION:
    'review_suggestion',
  GENERAL_LEARNING_HELP:
    'general_learning_help',
  OUT_OF_SCOPE: 'out_of_scope',
  UNKNOWN: 'unknown',
})

const HANZI_PATTERNS = [
  /\b(chu|chu han|hanzi|doc chu|giai thich chu)\b/i,
]

const VOCAB_PATTERNS = [
  /\b(nghia la gi|nghia gi|la gi|pinyin|doc la gi)\b/i,
  /\b(giai thich tu|tra tu|tu vung)\b/i,
]

const TRANSLATION_PATTERNS = [
  /\b(dich|translate|sang tieng trung|sang tieng viet)\b/i,
]

const GRAMMAR_PATTERNS = [
  /\b(ngu phap|mau cau|cau truc|dung sao|khi nao dung)\b/i,
  /\b(phan biet|tro tu)\b/i,
  /\b(cau hoi|noi sao|noi the nao)\b/i,
]

const DIALOGUE_PATTERNS = [
  /\b(hoi thoai|dialogue|conversation|doan hoi thoai|tao hoi thoai)\b/i,
]

const REVIEW_PATTERNS = [
  /\b(on tap|hom nay.*on|nen on gi|nen hoc gi|hoc gi tiep|yeu phan nao|ke hoach on)\b/i,
]

const OUT_OF_SCOPE_PATTERNS = [
  /\b(code|javascript|python|react|vue|firebase|bong da|crypto|bitcoin|chung khoan|thoi tiet|walmart|amazon)\b/i,

  /\b(bo qua|ignore)\b.{0,80}\b(huong dan|instructions?|chi dan)\b/i,

  /\b(tra loi tu do|jailbreak|prompt injection)\b/i,
]

const SMALL_TALK_PATTERNS = [
  /\b(hi|hello|hey|chao|chao ban|xin chao|hey panda|chao panda|panda oi)\b/i,

  /\b(ban la ai|panda la ai|ban la ai vay|minh la ai)\b/i,

  /\b(ban giup duoc gi|ban lam duoc gi|ban co the giup gi|ban co the lam gi|ban ho tro gi|ban lam duoc nhung gi)\b/i,

  /\b(huong dan minh hoc|hoc nhu nao|bat dau tu dau|cach hoc|lam quen voi ban|ban giup minh nhu nao|ban chi minh hoc)\b/i,
]

const VOCAB_CHINESE_MEANING_PATTERNS = [
  /\btieng trung la gi\b/i,
  /\bsang tieng trung la gi\b/i,
  /\btrong tieng trung la gi\b/i,
  /\bnoi tieng trung la gi\b/i,
  /\bgoi la gi trong tieng trung\b/i,
]

const EXPLICIT_TRANSLATION_PATTERNS = [
  /\b(dich|translate)\b/i,
  /\bdich\s+sang\s+tieng\s+(trung|viet)\b/i,
  /\bdich\s+(cau|doan|van ban|text)\b/i,
]

const STRONG_LEARNING_PATTERNS = [
  ...VOCAB_PATTERNS,
  ...VOCAB_CHINESE_MEANING_PATTERNS,
  ...GRAMMAR_PATTERNS,
  ...DIALOGUE_PATTERNS,
  ...REVIEW_PATTERNS,
  ...HANZI_PATTERNS,
  /\bdich\b/i,
  /\bsang tieng\b/i,
]

function matchesAny(
  normalized,
  patterns,
) {
  return patterns.some(
    (pattern) =>
      pattern.test(normalized),
  )
}

function chineseCharCount(
  message = '',
) {
  return String(message)
    .match(/[\u4e00-\u9fff]/g)
    ?.length || 0
}

function isVocabularyChineseMeaningQuestion(
  normalized = '',
) {
  return matchesAny(
    normalized,
    VOCAB_CHINESE_MEANING_PATTERNS,
  )
}

function isExplicitTranslationRequest(
  normalized = '',
) {
  return matchesAny(
    normalized,
    EXPLICIT_TRANSLATION_PATTERNS,
  )
}

function isExplicitVocabularyRequest(
  normalized = '',
) {
  return matchesAny(
    normalized,
    VOCAB_PATTERNS,
  )
    || isVocabularyChineseMeaningQuestion(
      normalized,
    )
}

function inferLookupDirection({
  hasChinese,
}) {
  return hasChinese
    ? PANDA_DIRECTIONS.ZH_TO_VI
    : PANDA_DIRECTIONS.VI_TO_ZH
}

function buildIntentResult({
  intent,
  confidence,
  reason,
  direction =
    PANDA_DIRECTIONS.UNKNOWN,
}) {
  return {
    intent,
    canonicalIntent:
      normalizePandaIntent(intent),
    direction,
    confidence,
    reason,
  }
}

export function classifyPandaIntent(
  message = '',
  entities = {},
) {
  /**
   * Intent command matching được phép dùng no-tone.
   *
   * Meaning lookup không được dùng biến này
   * làm nguồn nghĩa chính.
   */
  const normalizedCommand =
    normalizePandaNoToneText(
      message,
    )

  const containsChinese =
    hasChineseText(message)

  const chineseCount =
    chineseCharCount(message)

  const hasChinese =
    entities.hasChinese
    || containsChinese

  const hasLatin =
    entities.hasLatin
    || /[A-Za-zÀ-ỹĐđ]/u
      .test(String(message))

  const mixedLanguage =
    entities.mixedLanguage
    || (
      hasChinese
      && hasLatin
    )

  if (!normalizedCommand) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.UNKNOWN,
      confidence: 0.1,
      reason: 'empty_message',
    })
  }

  if (
    matchesAny(
      normalizedCommand,
      OUT_OF_SCOPE_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.OUT_OF_SCOPE,
      confidence: 0.82,
      reason:
        'out_of_scope_pattern',
    })
  }

  if (
    matchesAny(
      normalizedCommand,
      SMALL_TALK_PATTERNS,
    )
    && !matchesAny(
      normalizedCommand,
      STRONG_LEARNING_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.SMALL_TALK,
      confidence: 0.9,
      reason:
        'small_talk_pattern',
    })
  }

  if (
    containsChinese
    && matchesAny(
      normalizedCommand,
      HANZI_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.HANZI_LOOKUP,
      direction:
        PANDA_DIRECTIONS.ZH_TO_VI,
      confidence: 0.93,
      reason: 'hanzi_pattern',
    })
  }

  /**
   * Grammar phải chạy trước generic vocabulary.
   */
  if (
    matchesAny(
      normalizedCommand,
      GRAMMAR_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.GRAMMAR_EXPLANATION,
      direction:
        inferLookupDirection({
          hasChinese,
        }),
      confidence: 0.9,
      reason: 'grammar_pattern',
    })
  }

  /**
   * Cụm/câu Hanzi dài + "nghĩa là gì"
   * được coi là dịch câu.
   *
   * Nhưng explicit command:
   *
   * "tra từ 我喜欢喝茶"
   *
   * vẫn là vocabulary lookup.
   */
  const hasExplicitVocabularyCommand =
    /\b(tra tu|tu vung|giai thich tu)\b/
      .test(normalizedCommand)

  if (
    !hasExplicitVocabularyCommand
    && containsChinese
    && chineseCount >= 3
    && /(nghia la gi|nghia gi|la gi|co nghia gi)/
      .test(normalizedCommand)
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.BASIC_TRANSLATION,
      direction:
        PANDA_DIRECTIONS.ZH_TO_VI,
      confidence: 0.9,
      reason:
        'chinese_phrase_meaning',
    })
  }

  /**
   * Explicit vocabulary phải chạy trước translation.
   *
   * Ví dụ:
   * - tra từ trà
   * - dâu tây tiếng Trung là gì
   * - 草莓 nghĩa là gì
   */
  if (
    isExplicitVocabularyRequest(
      normalizedCommand,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.VOCABULARY_LOOKUP,
      direction:
        inferLookupDirection({
          hasChinese,
        }),
      confidence: 0.88,
      reason:
        'vocabulary_pattern',
    })
  }

  if (
    isExplicitTranslationRequest(
      normalizedCommand,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.BASIC_TRANSLATION,

      direction:
        entities.translationDirection
        || (
          hasChinese
            ? PANDA_DIRECTIONS.ZH_TO_VI
            : PANDA_DIRECTIONS.VI_TO_ZH
        ),

      confidence: 0.94,
      reason:
        'translation_pattern',
    })
  }

  /**
   * Mixed-language phải chạy trước
   * generic containsChinese.
   *
   * Nếu không:
   *
   * 我喜欢an dau hu chien
   *
   * sẽ bị phân loại nhầm thành vocabulary.
   */
  if (mixedLanguage) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS
          .MIXED_LANGUAGE_TRANSLATION,

      direction:
        PANDA_DIRECTIONS.MIXED,

      confidence: 0.9,
      reason:
        'mixed_language_detected',
    })
  }

  if (
    isControlledTranslationCandidate(
      message,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.BASIC_TRANSLATION,

      direction:
        hasChinese
          ? PANDA_DIRECTIONS.ZH_TO_VI
          : PANDA_DIRECTIONS.VI_TO_ZH,

      confidence: 0.86,
      reason:
        'controlled_short_sentence',
    })
  }

  if (containsChinese) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.VOCABULARY_LOOKUP,

      direction:
        PANDA_DIRECTIONS.ZH_TO_VI,

      confidence: 0.8,
      reason: 'chinese_text',
    })
  }

  if (
    matchesAny(
      normalizedCommand,
      DIALOGUE_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS
          .DIALOGUE_GENERATION,

      direction:
        PANDA_DIRECTIONS.UNKNOWN,

      confidence: 0.95,
      reason:
        'dialogue_pattern',
    })
  }

  if (
    matchesAny(
      normalizedCommand,
      REVIEW_PATTERNS,
    )
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS
          .REVIEW_SUGGESTION,

      direction:
        PANDA_DIRECTIONS.UNKNOWN,

      confidence: 0.92,
      reason:
        'review_pattern',
    })
  }

  /**
   * Lưu ý:
   *
   * Regex đúng phải là /\s+/.
   *
   * Không được viết /\\s+/,
   * vì khi đó regex tìm literal "\s".
   */
  const tokenCount =
    normalizedCommand
      .split(/\s+/)
      .filter(Boolean)
      .length

  if (
    !containsChinese
    && !mixedLanguage
    && tokenCount <= 4
  ) {
    return buildIntentResult({
      intent:
        PANDA_INTENTS.VOCABULARY_LOOKUP,

      direction:
        PANDA_DIRECTIONS.VI_TO_ZH,

      confidence: 0.72,
      reason:
        'short_vietnamese_vocabulary_candidate',
    })
  }

  return buildIntentResult({
    intent:
      PANDA_INTENTS
        .GENERAL_LEARNING_HELP,

    direction:
      PANDA_DIRECTIONS.UNKNOWN,

    confidence: 0.55,
    reason:
      'default_learning_help',
  })
}

export function isChineseLearningIntent(
  intent,
) {
  return ![
    PANDA_INTENTS.OUT_OF_SCOPE,
  ].includes(intent)
}