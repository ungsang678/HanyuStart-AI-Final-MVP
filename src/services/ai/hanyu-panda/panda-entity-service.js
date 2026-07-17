import {
  findTopicByText,
} from './knowledge/panda-knowledge-index.js'

import {
  extractChineseTexts,
  hasChineseText as hasChineseCharacters,
  hasLatinText,
  hasVietnameseToneMarks,
  normalizeChineseText,
  normalizePandaAccentedText,
  normalizePandaNfcText,
  normalizePandaNoToneText,
  tokenizePandaText,
} from './knowledge/panda-data-normalizer.js'

import {
  PANDA_DIRECTIONS,
  PANDA_LANGUAGES,
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_SCRIPTS,
  createPandaCanonicalQueryHash,
  normalizePandaIntent,
} from './panda-contract.js'

const CHINESE_TEXT_MATCH_RE =
  /[\u4e00-\u9fff]+/gu

const QUOTED_TEXT_RE =
  /["“”'‘’]([^"“”'‘’]{1,240})["“”'‘’]/u

const LINE_COUNT_RE =
  /(\d{1,2})\s*(câu|dong|dòng|line|lines|luot|lượt)/iu

const MAX_EXTRACTED_TEXT_LENGTH = 240

const TRANSLATION_TARGET_PATTERNS = [
  /(?:toi|ban)?\s*muon\s*(?:ban)?\s*dich\s*(?:(?:ho|giup)\b)?\s*(?:toi|minh)?\s*(?:\d+|mot)?\s*cau\s*(?:nay)?\s*(?:la|:)?\s*(.+)$/i,

  /dich\s*(?:(?:ho|giup)\b)?\s*(?:toi|minh)?\s*(?:\d+|mot)?\s*cau\s*(?:nay)?\s*(?:la|:)?\s*(.+)$/i,

  /dich\s+sang\s+tieng\s+(trung|viet)\s*:?\s*(.+)$/i,

  /dich\s*(?:(?:ho|giup)\b)?\s*(?:\d+|mot)?\s*(?:cau|nay)?\s*(?:la|:)?\s*(.+)$/i,
]

const TRANSLATION_POSTFIX_RE =
  /\s+(?:ho|giup)\s+(?:toi|minh)$/i

const TRANSLATION_DIRECTION_PATTERN =
  /dich\s+sang\s+tieng\s+(trung|viet)/i

const CONTROLLED_VI_SUBJECTS = new Set([
  'toi',
  'ban',
  'minh',
  'chung',
  'chung toi',
  'chung ta',
])

const CONTROLLED_VI_VERBS = new Set([
  'thich',
  'muon',
  'uong',
  'an',
  'hoc',
  'di',
  'mua',
  'la',
  'co',
])

const CONTROLLED_ZH_SENTENCE_RE =
  /^[\u4e00-\u9fff，,。！？?!\s]+$/u

/**
 * Chỉ xóa command prefix đã biết.
 *
 * Không xóa token tùy ý ở giữa phrase.
 */
const COMMAND_PREFIX_PATTERNS = [
  /^(?:hanyu\s+panda|panda)\s*(?:ơi|oi)?\s*/u,

  /^(?:hãy|hay)\s+/u,

  /^(?:giúp|giup)\s+(?:tôi|toi|mình|minh)\s+/u,

  /^(?:giúp|giup|cho)\s+/u,

  /^(?:tra\s+(?:từ|tu|cứu|cuu)|giải\s+thích\s+từ|giai\s+thich\s+tu|từ\s+vựng|tu\s+vung)\s+/u,
]

/**
 * Chỉ xóa command suffix đã biết.
 */
const COMMAND_SUFFIX_PATTERNS = [
  /\s+(?:trong\s+)?(?:tiếng|tieng)\s+trung\s+(?:là|la)\s+gì$/u,

  /\s+(?:sang\s+)?(?:tiếng|tieng)\s+trung\s+(?:là|la)\s+gì$/u,

  /\s+(?:có\s+)?(?:nghĩa|nghia)(?:\s+(?:là|la))?\s+gì$/u,

  /\s+(?:đọc|doc)\s+(?:là|la)\s+gì$/u,

  /\s+pinyin(?:\s+(?:là|la)\s+gì)?$/u,
]

function trimToLimit(value = '') {
  return String(value || '')
    .trim()
    .slice(
      0,
      MAX_EXTRACTED_TEXT_LENGTH,
    )
}

/**
 * Phrase-first extraction.
 *
 * Giữ nguyên phrase đầy đủ sau khi loại prefix/suffix.
 * Không tách token và không lấy token cuối.
 */
function stripKnownCommandAffixes(
  value = '',
) {
  let text =
    normalizePandaAccentedText(value)

  if (!text) {
    return ''
  }

  let changed = true

  while (changed && text) {
    changed = false

    for (
      const pattern
      of COMMAND_PREFIX_PATTERNS
    ) {
      const next = text
        .replace(pattern, '')
        .trim()

      if (next !== text) {
        text = next
        changed = true
      }
    }

    for (
      const pattern
      of COMMAND_SUFFIX_PATTERNS
    ) {
      const next = text
        .replace(pattern, '')
        .trim()

      if (next !== text) {
        text = next
        changed = true
      }
    }
  }

  return text
    .replace(/\s+/g, ' ')
    .trim()
}

function detectScript({
  hasChinese,
  hasLatin,
}) {
  if (hasChinese && hasLatin) {
    return PANDA_SCRIPTS.MIXED
  }

  if (hasChinese) {
    return PANDA_SCRIPTS.HANZI
  }

  if (hasLatin) {
    return PANDA_SCRIPTS.LATIN
  }

  return PANDA_SCRIPTS.EMPTY
}

function detectLanguage(script) {
  if (script === PANDA_SCRIPTS.HANZI) {
    return PANDA_LANGUAGES.ZH
  }

  if (script === PANDA_SCRIPTS.LATIN) {
    return PANDA_LANGUAGES.VI
  }

  if (script === PANDA_SCRIPTS.MIXED) {
    return PANDA_LANGUAGES.MIXED
  }

  return PANDA_LANGUAGES.UNKNOWN
}

function inferDirection({
  intentResult = {},
  entities = {},
} = {}) {
  if (
    Object
      .values(PANDA_DIRECTIONS)
      .includes(intentResult.direction)
  ) {
    return intentResult.direction
  }

  if (
    Object
      .values(PANDA_DIRECTIONS)
      .includes(
        entities.translationDirection,
      )
  ) {
    return entities.translationDirection
  }

  if (
    entities.detectedScript
    === PANDA_SCRIPTS.HANZI
  ) {
    return PANDA_DIRECTIONS.ZH_TO_VI
  }

  if (
    entities.detectedScript
    === PANDA_SCRIPTS.LATIN
  ) {
    return PANDA_DIRECTIONS.VI_TO_ZH
  }

  if (
    entities.detectedScript
    === PANDA_SCRIPTS.MIXED
  ) {
    return PANDA_DIRECTIONS.MIXED
  }

  return PANDA_DIRECTIONS.UNKNOWN
}

function choosePhraseCandidate({
  entities,
  direction,
  canonicalIntent,
}) {
  if (entities.quotedText) {
    return {
      value:
        normalizePandaAccentedText(
          entities.quotedText,
        ),
      rule: 'quoted_text',
      confidence: 1,
    }
  }

  if (
    direction
    === PANDA_DIRECTIONS.MIXED
  ) {
    return {
      value:
        entities.normalizedAccented,
      rule: 'mixed_full_query',
      confidence: 0.8,
    }
  }

  if (
    direction
      === PANDA_DIRECTIONS.ZH_TO_VI
    && entities.primaryChineseTerm
  ) {
    return {
      value:
        entities.primaryChineseTerm,
      rule: 'primary_chinese_term',
      confidence: 1,
    }
  }

  if (
    canonicalIntent === 'translation'
    && entities.translationText
  ) {
    return {
      value:
        normalizePandaAccentedText(
          entities.translationText,
        ),
      rule: 'translation_target',
      confidence: 0.98,
    }
  }

  if (entities.vietnameseText) {
    return {
      value:
        normalizePandaAccentedText(
          entities.vietnameseText,
        ),
      rule:
        'phrase_after_command_affix_removal',
      confidence: 0.96,
    }
  }

  if (entities.primaryChineseTerm) {
    return {
      value:
        entities.primaryChineseTerm,
      rule: 'primary_chinese_term',
      confidence: 0.95,
    }
  }

  if (
    canonicalIntent === 'translation'
    && entities.translationFallback
  ) {
    return {
      value:
        normalizePandaAccentedText(
          entities.translationFallback,
        ),
      rule: 'translation_fallback',
      confidence: 0.75,
    }
  }

  return {
    value:
      entities.normalizedAccented,
    rule: 'normalized_full_query',
    confidence:
      entities.normalizedAccented
        ? 0.5
        : 0,
  }
}

export function isControlledTranslationCandidate(
  message = '',
) {
  const raw =
    String(message || '').trim()

  const normalized =
    normalizePandaNoToneText(raw)

  if (!normalized) {
    return false
  }

  const chineseCount =
    extractChineseText(raw)
      .join('')
      .length

  if (
    chineseCount >= 4
    && chineseCount <= 32
    && CONTROLLED_ZH_SENTENCE_RE
      .test(raw)
  ) {
    return true
  }

  const tokens = normalized
    .split(/\s+/)
    .filter(Boolean)

  if (
    tokens.length < 3
    || tokens.length > 10
  ) {
    return false
  }

  const hasSubject = tokens.some(
    (token, index) => (
      CONTROLLED_VI_SUBJECTS
        .has(token)
      || (
        token === 'chung'
        && ['toi', 'ta']
          .includes(tokens[index + 1])
      )
    ),
  )

  const hasVerb = tokens.some(
    (token) =>
      CONTROLLED_VI_VERBS.has(token),
  )

  return hasSubject && hasVerb
}

export function extractChineseText(
  message = '',
) {
  const matches =
    normalizePandaNfcText(message)
      .match(CHINESE_TEXT_MATCH_RE)
    || []

  return [
    ...new Set(
      matches
        .map(normalizeChineseText)
        .filter(Boolean),
    ),
  ]
}

export function extractQuotedText(
  message = '',
) {
  const match =
    normalizePandaNfcText(message)
      .match(QUOTED_TEXT_RE)

  return trimToLimit(
    match?.[1] || '',
  )
}

export function extractRequestedLineCount(
  message = '',
) {
  const match =
    normalizePandaNfcText(message)
      .match(LINE_COUNT_RE)

  if (!match) {
    return null
  }

  const value =
    Number.parseInt(match[1], 10)

  if (Number.isNaN(value)) {
    return null
  }

  return Math.max(
    2,
    Math.min(value, 6),
  )
}

/**
 * Giữ export cũ để các module hiện tại không bị lỗi.
 *
 * Hàm mới chỉ xóa prefix/suffix đã biết,
 * không còn xóa dấu hoặc phá phrase.
 */
export function stripCommandWords(
  message = '',
) {
  return stripKnownCommandAffixes(
    message,
  )
}

export function extractVietnameseCandidate(
  message = '',
) {
  const quoted =
    extractQuotedText(message)

  if (quoted) {
    return trimToLimit(
      normalizePandaAccentedText(
        quoted,
      ),
    )
  }

  const noChinese =
    normalizePandaNfcText(message)
      .replace(
        CHINESE_TEXT_MATCH_RE,
        ' ',
      )

  return trimToLimit(
    stripKnownCommandAffixes(
      noChinese,
    ),
  )
}

export function extractDialogueTopic(
  message = '',
) {
  const topic =
    findTopicByText(message)

  return topic?.id || null
}

/**
 * Phân tích lexical.
 *
 * Chưa quyết định final intent ở bước này.
 */
export function extractPandaEntities(
  message = '',
) {
  const rawMessage =
    String(message || '')

  const nfcMessage =
    normalizePandaNfcText(rawMessage)

  const displayMessage =
    nfcMessage.trim()

  const normalizedAccented =
    normalizePandaAccentedText(
      nfcMessage,
    )

  const normalizedNoTone =
    normalizePandaNoToneText(
      nfcMessage,
    )

  const chineseTerms =
    extractChineseText(nfcMessage)

  const quotedText =
    extractQuotedText(nfcMessage)

  const requestedLineCount =
    extractRequestedLineCount(
      nfcMessage,
    )

  const vietnameseText =
    extractVietnameseCandidate(
      nfcMessage,
    )

  const topic =
    extractDialogueTopic(nfcMessage)

  const translationText =
    extractTranslationTarget(
      nfcMessage,
    )

  /**
   * Với query tiếng Trung có command tiếng Việt:
   *
   * "我喜欢喝茶 nghĩa là gì"
   *
   * translationFallback phải là:
   *
   * "我喜欢喝茶"
   *
   * Không được giữ cả suffix command.
   */
  const translationFallback =
    translationText
      ? ''
      : (
        chineseTerms[0]
        || extractTranslationFallback(
          nfcMessage,
        )
      )

  const translationDirection =
    translationText
      ? detectTranslationDirection(
        nfcMessage,
        translationText,
      )
      : null

  const containsChinese =
    hasChineseCharacters(nfcMessage)

  const containsLatin =
    hasLatinText(nfcMessage)

  const detectedScript =
    detectScript({
      hasChinese: containsChinese,
      hasLatin: containsLatin,
    })

  const detectedLanguage =
    detectLanguage(detectedScript)

  const mixedLanguage =
    detectedScript
      === PANDA_SCRIPTS.MIXED

  const isLatinWithoutVietnameseDiacritics =
    containsLatin
    && !hasVietnameseToneMarks(
      nfcMessage,
    )

  const preliminaryCandidate =
    quotedText
    || chineseTerms[0]
    || vietnameseText
    || translationText
    || normalizedAccented

  return {
    rawMessage,
    displayMessage,
    nfcMessage,

    normalizedAccented,
    normalizedNoTone,

    /**
     * Compatibility field cho code cũ.
     *
     * Khi migrate xong các service, field này
     * có thể được deprecated.
     */
    normalizedMessage:
      normalizedNoTone,

    chineseTerms,
    primaryChineseTerm:
      chineseTerms[0] || '',

    quotedText,
    vietnameseText,

    translationText,
    translationFallback,
    translationDirection,

    topic,
    requestedLineCount,

    containsChinese,
    hasChinese: containsChinese,

    containsLatin,
    hasLatin: containsLatin,

    mixedLanguage,
    detectedScript,
    detectedLanguage,

    isLatinWithoutVietnameseDiacritics,

    /**
     * Compatibility field.
     */
    hasUnaccentedVietnamese:
      isLatinWithoutVietnameseDiacritics,

    preliminaryCandidate,

    preliminaryCandidateNoTone:
      normalizePandaNoToneText(
        preliminaryCandidate,
      ),
  }
}

/**
 * Tạo canonical query sau khi intent đã được phân loại.
 */
export function finalizeCanonicalPandaQuery({
  message = '',
  entities = null,
  intentResult = {},
} = {}) {
  const resolvedEntities =
    entities
    || extractPandaEntities(message)

  const intent =
    intentResult.intent
    || 'unknown'

  const canonicalIntent =
    intentResult.canonicalIntent
    || normalizePandaIntent(intent)

  const direction =
    inferDirection({
      intentResult,
      entities: resolvedEntities,
    })

  const candidate =
    choosePhraseCandidate({
      entities: resolvedEntities,
      direction,
      canonicalIntent,
    })

  const phraseCandidate =
    direction
      === PANDA_DIRECTIONS.ZH_TO_VI
      ? normalizeChineseText(
        candidate.value,
      )
      : normalizePandaAccentedText(
        candidate.value,
      )

  const phraseCandidateNoTone =
    normalizePandaNoToneText(
      phraseCandidate,
    )

  const tokens =
    direction
      === PANDA_DIRECTIONS.ZH_TO_VI
      ? (
        phraseCandidate
          ? [phraseCandidate]
          : []
      )
      : tokenizePandaText(
        phraseCandidate,
      )

  const tokensNoTone =
    direction
      === PANDA_DIRECTIONS.ZH_TO_VI
      ? (
        phraseCandidate
          ? [phraseCandidate]
          : []
      )
      : tokenizePandaText(
        phraseCandidateNoTone,
      )

  const isNoToneInput =
    resolvedEntities.detectedScript
      === PANDA_SCRIPTS.LATIN
    && Boolean(phraseCandidate)
    && phraseCandidate
      === phraseCandidateNoTone

  const canonicalQuery = {
    schemaVersion:
      PANDA_QUERY_SCHEMA_VERSION,

    rawQuery:
      resolvedEntities.rawMessage,

    displayQuery:
      resolvedEntities.displayMessage,

    nfcQuery:
      resolvedEntities.nfcMessage,

    normalizedAccented:
      resolvedEntities.normalizedAccented,

    normalizedNoTone:
      resolvedEntities.normalizedNoTone,

    phraseCandidate,
    phraseCandidateNoTone,

    tokens,
    tokensNoTone,

    detectedScript:
      resolvedEntities.detectedScript,

    detectedLanguage:
      resolvedEntities.detectedLanguage,

    containsChinese:
      resolvedEntities.containsChinese,

    containsLatin:
      resolvedEntities.containsLatin,

    isNoToneInput,

    intent,
    canonicalIntent,
    direction,

    intentConfidence:
      Number(
        intentResult.confidence || 0,
      ),

    intentReason:
      intentResult.reason
      || 'unknown',

    extractionRule:
      candidate.rule,

    extractionConfidence:
      candidate.confidence,

  }

  return Object.freeze({
    ...canonicalQuery,
    queryHash:
      createPandaCanonicalQueryHash(
        canonicalQuery,
      ),
  })
}

export function hasChineseText(
  message = '',
) {
  return hasChineseCharacters(
    message,
  )
}

export function extractTranslationTarget(
  message = '',
) {
  const quoted =
    extractQuotedText(message)

  if (quoted) {
    return trimToLimit(
      normalizePandaAccentedText(
        quoted,
      ),
    )
  }

  const raw =
    normalizePandaNfcText(message)
      .trim()

  const directCommand =
    raw.match(
      /^(?:dịch|dich|translate)\b\s*(.*)$/iu,
    )

  if (directCommand) {
    const target =
      directCommand[1]
        .replace(
          /^(?:hộ|ho|giúp|giup)(?:\s+|$)/iu,
          '',
        )
        .replace(
          /^(?:(?:tôi|toi|minh)(?:\s+|$))?(?:(?:một|mot|\d+)\s*)?(?:câu|cau)(?:\s+(?:này|nay))?\s*(?:là|:)?\s*/iu,
          '',
        )
        .replace(
          /^sang\s+(?:tiếng|tieng)\s+(?:trung|viet|việt)\s*:?\s*/iu,
          '',
        )
        .trim()

    if (target) {
      return trimToLimit(
        normalizePandaAccentedText(
          target,
        ),
      )
    }
  }

  const normalizedNoTone =
    normalizePandaNoToneText(raw)

  if (!normalizedNoTone) {
    return ''
  }

  for (
    const pattern
    of TRANSLATION_TARGET_PATTERNS
  ) {
    const match =
      normalizedNoTone.match(pattern)

    if (!match) {
      continue
    }

    const matchedNoTone =
      match[match.length - 1]
        ?.trim()

    if (!matchedNoTone) {
      continue
    }

    const cleaned =
      matchedNoTone
        .replace(
          TRANSLATION_POSTFIX_RE,
          '',
        )
        .trim()

    return trimToLimit(cleaned)
  }

  return ''
}

/**
 * Fallback câu dịch khi không có prefix "dịch".
 */
export function extractTranslationFallback(
  message = '',
) {
  return normalizePandaAccentedText(
    message,
  )
    .replace(
      /\b(?:dịch|dich)\b/gu,
      ' ',
    )
    .replace(
      /sang\s+(?:tiếng|tieng)\s+(?:trung|viet|việt)/gu,
      ' ',
    )
    .replace(
      /^(?:hãy|hay|giúp|giup|mình|minh|cho|panda|hanyu panda)\s+/u,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(
      0,
      MAX_EXTRACTED_TEXT_LENGTH,
    )
}

export function detectTranslationDirection(
  message = '',
  translationText = '',
) {
  const normalizedNoTone =
    normalizePandaNoToneText(
      message,
    )

  const directionMatch =
    normalizedNoTone.match(
      TRANSLATION_DIRECTION_PATTERN,
    )

  if (directionMatch) {
    return directionMatch[1] === 'viet'
      ? PANDA_DIRECTIONS.ZH_TO_VI
      : PANDA_DIRECTIONS.VI_TO_ZH
  }

  const combined =
    `${translationText} ${message}`

  return hasChineseCharacters(combined)
    ? PANDA_DIRECTIONS.ZH_TO_VI
    : PANDA_DIRECTIONS.VI_TO_ZH
}
