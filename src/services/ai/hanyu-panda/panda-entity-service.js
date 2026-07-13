import { findTopicByText, normalizePandaText, normalizeChineseText } from './knowledge/panda-knowledge-index.js'

const CHINESE_TEXT_RE = /[\u4e00-\u9fff]+/g
const LATIN_TEXT_RE = /[a-zA-Z]+/g
const QUOTED_TEXT_RE = /["“”'‘’]([^"“”'‘’]{1,240})["“”'‘’]/

const LINE_COUNT_RE = /(\d{1,2})\s*(câu|dong|dòng|line|lines|luot|lượt)/i
const MAX_EXTRACTED_TEXT_LENGTH = 240

// Patterns run against the normalized (diacritic-stripped) message so they work
// whether the user typed "dịch" or "dich". They capture the text to translate.
const TRANSLATION_TARGET_PATTERNS = [
  // tôi muốn bạn dịch (hộ|giúp) (tôi|mình) (1|một) câu (này) (là|:) <text>
  /(?:toi|ban)?\s*muon\s*(?:ban)?\s*dich\s*(?:(?:ho|giup)\b)?\s*(?:toi|minh)?\s*(?:\d+|mot|một)?\s*cau\s*(?:nay)?\s*(?:la|:)?\s*(.+)$/i,
  // dịch (hộ|giúp) (tôi|mình) (1|một) câu (này) (là|:) <text>
  /dich\s*(?:(?:ho|giup)\b)?\s*(?:toi|minh)?\s*(?:\d+|mot|một)?\s*cau\s*(?:nay)?\s*(?:la|:)?\s*(.+)$/i,
  // dịch sang tiếng trung | việt : <text>
  /dich\s+sang\s+tieng\s+(trung|viet)\s*:?\s*(.+)$/i,
  // dịch (hộ|giúp)? (câu này)? (là|:)? <text>
  /dich\s*(?:(?:ho|giup)\b)?\s*(?:\d+|mot|một)?\s*(?:cau|nay)?\s*(?:la|:)?\s*(.+)$/i,
]

// New patterns to handle "hộ tôi" or "giúp tôi" at the end of the sentence
const TRANSLATION_POSTFIX_RE = /\s+(?:ho|giup)\s+(?:toi|minh)$/i

const TRANSLATION_DIRECTION_PATTERN = /dich\s+sang\s+tieng\s+(trung|viet)/i

const CONTROLLED_VI_SUBJECTS = new Set(['toi', 'ban', 'minh', 'chung', 'chung toi', 'chung ta'])
const CONTROLLED_VI_VERBS = new Set(['thich', 'muon', 'uong', 'an', 'hoc', 'di', 'mua', 'la', 'co'])
const CONTROLLED_ZH_SENTENCE_RE = /^[\u4e00-\u9fff，,。！？?!\s]+$/u

export function isControlledTranslationCandidate(message = '') {
  const raw = String(message || '').trim()
  const normalized = normalizePandaText(raw)
  if (!normalized) return false

  const chineseCount = extractChineseText(raw).join('').length
  if (chineseCount >= 4 && chineseCount <= 32 && CONTROLLED_ZH_SENTENCE_RE.test(raw)) return true

  const tokens = normalized.split(/\s+/).filter(Boolean)
  if (tokens.length < 3 || tokens.length > 10) return false
  const hasSubject = tokens.some((token, index) => (
    CONTROLLED_VI_SUBJECTS.has(token)
    || (token === 'chung' && ['toi', 'ta'].includes(tokens[index + 1]))
  ))
  const hasVerb = tokens.some((token) => CONTROLLED_VI_VERBS.has(token))
  return hasSubject && hasVerb
}

export function extractChineseText(message = '') {
  const matches = String(message).match(CHINESE_TEXT_RE) || []
  return [...new Set(matches.map(normalizeChineseText).filter(Boolean))]
}

export function extractQuotedText(message = '') {
  const match = String(message).match(QUOTED_TEXT_RE)
  return match?.[1]?.trim() || ''
}

export function extractRequestedLineCount(message = '') {
  const match = String(message).match(LINE_COUNT_RE)
  if (!match) return null
  const value = Number.parseInt(match[1], 10)
  if (Number.isNaN(value)) return null
  return Math.max(2, Math.min(value, 6))
}

export function stripCommandWords(message = '') {
  return normalizePandaText(message)
    .replace(/^(tra tu|tra cuu|hay|hãy|giup|minh|giúp|cho|toi|tôi|panda|hanyu panda)\s+/g, '')
    .replace(/\b(nghia la gi|nghia gi|la gi|giai thich|giải thích|tu|từ|cum tu|cụm từ|dich|dịch|sang tieng trung|sang tiếng trung|sang tieng viet|sang tiếng việt)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractVietnameseCandidate(message = '') {
  const quoted = extractQuotedText(message)
  if (quoted) return quoted.slice(0, MAX_EXTRACTED_TEXT_LENGTH)

  const noChinese = String(message).replace(CHINESE_TEXT_RE, ' ')
  const cleaned = stripCommandWords(noChinese)
  return cleaned.slice(0, MAX_EXTRACTED_TEXT_LENGTH)
}

export function extractDialogueTopic(message = '') {
  const topic = findTopicByText(message)
  return topic?.id || null
}

export function extractPandaEntities(message = '') {
  const rawMessage = String(message || '')
  const chineseTerms = extractChineseText(rawMessage)
  const quotedText = extractQuotedText(rawMessage)
  const requestedLineCount = extractRequestedLineCount(rawMessage)
  const vietnameseText = extractVietnameseCandidate(rawMessage)
  const topic = extractDialogueTopic(rawMessage)
  const translationText = extractTranslationTarget(rawMessage)
  const translationDirection = translationText ? detectTranslationDirection(rawMessage, translationText) : null

  const hasChinese = chineseTerms.length > 0
  const hasLatin = !!rawMessage.match(LATIN_TEXT_RE)
  
  // Detect unaccented Vietnamese (simplistic check: Latin text but no Vietnamese diacritics)
  // Vietnamese diacritics: à á ạ ả ã â ă ê è é ẹ ẻ ẽ í ì í...
  const hasVietnameseDiacritics = /[àáạảãâăêèéẹẻẽôôơừứựửữưìíịỉĩđ]/i.test(rawMessage)
  const hasUnaccentedVietnamese = hasLatin && !hasVietnameseDiacritics

  return {
    rawMessage,
    normalizedMessage: normalizePandaText(rawMessage),
    chineseTerms,
    primaryChineseTerm: chineseTerms[0] || '',
    quotedText,
    vietnameseText,
    translationText,
    translationFallback: translationText ? '' : extractTranslationFallback(rawMessage),
    translationDirection,
    topic,
    requestedLineCount,
    containsChinese: hasChinese,
    hasChinese,
    hasLatin,
    hasUnaccentedVietnamese,
    mixedLanguage: hasChinese && hasLatin,
  }
}


export function hasChineseText(message = '') {
  return extractChineseText(message).length > 0
}

export function extractTranslationTarget(message = '') {
  const quoted = extractQuotedText(message)
  if (quoted) return quoted.slice(0, MAX_EXTRACTED_TEXT_LENGTH)

  const raw = String(message || '').trim()
  const directCommand = raw.match(/^(?:dịch|dich|translate)\b\s*(.*)$/iu)
  if (directCommand) {
    let target = directCommand[1]
      .replace(/^(?:hộ|ho|giúp|giup)(?:\s+|$)/iu, '')
      .replace(/^(?:(?:tôi|toi|minh)(?:\s+|$))?(?:(?:một|mot|\d+)\s*)?câu(?:\s+này)?\s*(?:là|:)?\s*/iu, '')
      .replace(/^sang\s+tiếng\s+(?:trung|viet|việt)\s*:?\s*/iu, '')
      .trim()
    if (target) return target.slice(0, MAX_EXTRACTED_TEXT_LENGTH)
  }

  const normalized = normalizePandaText(raw)
  if (!normalized) return ''

  for (const pattern of TRANSLATION_TARGET_PATTERNS) {
    const match = normalized.match(pattern)
    if (match) {
      let text = match[match.length - 1]?.trim()
      if (text) {
        text = text.replace(TRANSLATION_POSTFIX_RE, '').trim()
        return text.slice(0, MAX_EXTRACTED_TEXT_LENGTH)
      }
    }
  }

  return ''
}

// Fallback sentence for translation when no explicit "dịch ..." prefix is used.
// Unlike stripCommandWords, this keeps subject pronouns such as "tôi".
export function extractTranslationFallback(message = '') {
  return normalizePandaText(message)
    .replace(/\bdich\b/g, ' ')
    .replace(/sang tieng (trung|viet)/g, ' ')
    .replace(/^(hay|hãy|giup|minh|cho|panda|hanyu panda)\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT_LENGTH)
}

export function detectTranslationDirection(message = '', translationText = '') {
  const normalized = normalizePandaText(message)
  const dirMatch = normalized.match(TRANSLATION_DIRECTION_PATTERN)
  if (dirMatch) return dirMatch[1] === 'viet' ? 'zh_to_vi' : 'vi_to_zh'

  const combined = `${translationText} ${normalized}`
  return hasChineseText(combined) ? 'zh_to_vi' : 'vi_to_zh'
}
