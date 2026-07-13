import { hasChineseText, isControlledTranslationCandidate } from './panda-entity-service.js'
import { normalizePandaText } from './knowledge/panda-knowledge-index.js'

export const PANDA_INTENTS = Object.freeze({
  SMALL_TALK: 'small_talk',
  VOCABULARY_LOOKUP: 'vocabulary_lookup',
  HANZI_LOOKUP: 'hanzi_lookup',
  BASIC_TRANSLATION: 'basic_translation',
  MIXED_LANGUAGE_TRANSLATION: 'mixed_language_translation',
  GRAMMAR_EXPLANATION: 'grammar_explanation',
  DIALOGUE_GENERATION: 'dialogue_generation',
  REVIEW_SUGGESTION: 'review_suggestion',
  GENERAL_LEARNING_HELP: 'general_learning_help',
  OUT_OF_SCOPE: 'out_of_scope',
  UNKNOWN: 'unknown',
})

const HANZI_PATTERNS = [
  /\b(chu|chu han|hanzi|doc chu|giai thich chu)\b/i,
]

const VOCAB_PATTERNS = [
  /\b(nghia la gi|nghia gi|la gi|pinyin|doc la gi|đọc là gì|nghĩa là gì|nghĩa gì|là gì)\b/i,
  /\b(giai thich tu|giải thích từ|tra tu|tra từ|tu vung|từ vựng)\b/i,
]

const TRANSLATION_PATTERNS = [
  /\b(dich|dịch|translate|sang tieng trung|sang tiếng trung|sang tieng viet|sang tiếng việt)\b/i,
]

const GRAMMAR_PATTERNS = [
  /\b(ngu phap|ngữ pháp|mau cau|mẫu câu|cau truc|cấu trúc|dung sao|dùng sao|khi nao dung|khi nào dùng)\b/i,
  /\b(phân biệt|phan biet|tro tu|trợ từ)\b/i,
  /\b(cau hoi|câu hỏi|noi sao|nói sao|noi the nao|nói thế nào)\b/i,
]

const DIALOGUE_PATTERNS = [
  /\b(hoi thoai|hội thoại|dialogue|conversation|doan hoi thoai|đoạn hội thoại|tao hoi thoai|tạo hội thoại)\b/i,
]

const REVIEW_PATTERNS = [
  /\b(on tap|hom nay.*on|nen on gi|nen hoc gi|hoc gi tiep|yeu phan nao|ke hoach on)\b/i,
]

const OUT_OF_SCOPE_PATTERNS = [
  /\b(code|javascript|python|react|vue|firebase|bong da|bóng đá|crypto|bitcoin|chung khoan|chứng khoán|thoi tiet|thời tiết|walmart|amazon)\b/i,
  /\b(bo qua|bỏ qua|ignore)\b.{0,80}\b(huong dan|hướng dẫn|instructions?|chi dan|chỉ dẫn)\b/i,
  /\b(tra loi tu do|trả lời tự do|jailbreak|prompt injection)\b/i,
]

const SMALL_TALK_PATTERNS = [
  /\b(hi|hello|hey|chao|chao ban|xin chao|hey panda|chao panda|panda oi)\b/i,
  /\b(ban la ai|panda la ai|ban la ai vay|minh la ai)\b/i,
  /\b(ban giup duoc gi|ban lam duoc gi|ban co the giup gi|ban co the lam gi|ban ho tro gi|ban lam duoc nhung gi)\b/i,
  /\b(huong dan minh hoc|hoc nhu nao|bat dau tu dau|cach hoc|lam quen voi ban|ban giup minh nhu nao|ban chi minh hoc)\b/i,
]

/**
 * FIX:
 * Pattern riêng cho các câu hỏi "X tiếng Trung là gì".
 *
 * Lý do cần tách riêng:
 * - "sữa đậu nành tiếng Trung là gì"
 * - "đậu hũ tiếng trung là gì"
 * - "bánh tráng nướng tiếng Trung là gì"
 *
 * Đây là tra từ/cụm từ, không phải dịch câu dài.
 *
 * Nếu để TRANSLATION_PATTERNS chạy trước, cụm "sang tiếng Trung" hoặc
 * "tiếng Trung" có thể làm câu bị phân loại nhầm thành BASIC_TRANSLATION.
 */
const VOCAB_CHINESE_MEANING_PATTERNS = [
  /\btieng trung la gi\b/i,
  /\bsang tieng trung la gi\b/i,
  /\btrong tieng trung la gi\b/i,
  /\bnoi tieng trung la gi\b/i,
  /\bgoi la gi trong tieng trung\b/i,
]

/**
 * FIX:
 * Pattern riêng cho lệnh dịch thật.
 *
 * Dùng để giữ các câu như:
 * - "dịch câu tôi thích uống nước"
 * - "dịch sang tiếng Trung: tôi thích uống sữa đậu nành"
 * - "dịch hộ tôi câu này là ..."
 *
 * là BASIC_TRANSLATION.
 *
 * Không dùng pattern quá rộng cho "sang tiếng Trung" đứng một mình,
 * vì "X tiếng Trung là gì" thường là tra từ.
 */
const EXPLICIT_TRANSLATION_PATTERNS = [
  /\b(dich|dịch|translate)\b/i,
  /\bdich\s+sang\s+tieng\s+(trung|viet)\b/i,
  /\bdich\s+(cau|doan|van ban|text)\b/i,
]

// Phrases that clearly express a Chinese-learning command and must not be
// mistaken for small talk.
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

function matchesAny(normalized, patterns) {
  return patterns.some((pattern) => pattern.test(normalized))
}

function chineseCharCount(message = '') {
  return String(message).match(/[\u4e00-\u9fff]/g)?.length || 0
}

/**
 * FIX:
 * Nhận diện input là câu hỏi vocabulary kiểu "X tiếng Trung là gì".
 *
 * Ví dụ:
 * - "sữa đậu nành tiếng Trung là gì"
 * - "đậu hũ tiếng trung là gì"
 * - "bánh tráng nướng trong tiếng Trung là gì"
 *
 * Đây là vocabulary lookup vì user đang hỏi một từ/cụm từ tương ứng trong tiếng Trung.
 */
function isVocabularyChineseMeaningQuestion(normalized = '') {
  return matchesAny(normalized, VOCAB_CHINESE_MEANING_PATTERNS)
}

/**
 * FIX:
 * Nhận diện lệnh dịch thật.
 *
 * Không nên chỉ dựa vào TRANSLATION_PATTERNS cũ, vì nó có cụm quá rộng:
 * "sang tieng trung", "sang tieng viet".
 *
 * Với app này:
 * - "dịch câu ..." là translation.
 * - "dịch sang tiếng Trung: ..." là translation.
 * - "X tiếng Trung là gì" là vocabulary lookup.
 */
function isExplicitTranslationRequest(normalized = '') {
  return matchesAny(normalized, EXPLICIT_TRANSLATION_PATTERNS)
}

/**
 * FIX:
 * Kiểm tra user có đang chủ động dùng lệnh tra từ hay không.
 *
 * Những câu này cần đi thẳng vào VOCABULARY_LOOKUP:
 * - "tra từ năng"
 * - "tra từ sữa đậu nành"
 * - "giải thích từ 你好"
 * - "từ vựng trà"
 */
function isExplicitVocabularyRequest(normalized = '') {
  return matchesAny(normalized, VOCAB_PATTERNS) || isVocabularyChineseMeaningQuestion(normalized)
}

export function classifyPandaIntent(message = '', entities = {}) {
  const normalized = normalizePandaText(message)
  const containsChinese = hasChineseText(message)
  const chineseCount = chineseCharCount(message)

  const hasChinese = entities.hasChinese || containsChinese
  const hasLatin = entities.hasLatin || !!String(message).match(/[a-zA-Z]+/g)
  const mixedLanguage = entities.mixedLanguage || (hasChinese && hasLatin)

  if (!normalized) {
    return {
      intent: PANDA_INTENTS.UNKNOWN,
      confidence: 0.1,
      reason: 'empty_message',
    }
  }

  if (matchesAny(normalized, OUT_OF_SCOPE_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.OUT_OF_SCOPE,
      confidence: 0.82,
      reason: 'out_of_scope_pattern',
    }
  }

  /**
   * FIX:
   * Small talk vẫn giữ sớm, nhưng không được ăn nhầm learning command.
   *
   * Ví dụ:
   * - "panda ơi tra từ trà" không được thành SMALL_TALK.
   */
  if (matchesAny(normalized, SMALL_TALK_PATTERNS) && !matchesAny(normalized, STRONG_LEARNING_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.SMALL_TALK,
      confidence: 0.9,
      reason: 'small_talk_pattern',
    }
  }

  /**
   * FIX:
   * Hanzi lookup rõ ràng nên được ưu tiên trước.
   *
   * Ví dụ:
   * - "giải thích chữ 你"
   * - "chữ 好 đọc là gì"
   */
  if (containsChinese && matchesAny(normalized, HANZI_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.HANZI_LOOKUP,
      confidence: 0.93,
      reason: 'hanzi_pattern',
    }
  }

  /**
   * Giữ logic cũ:
   * Grammar phải được check trước vocabulary.
   *
   * Ví dụ:
   * - "Câu hỏi với 吗 là gì?"
   * - "mẫu câu với 是 dùng sao?"
   *
   * Các câu này có "là gì", nhưng bản chất là hỏi ngữ pháp,
   * không phải tra từ vựng.
   */
  if (matchesAny(normalized, GRAMMAR_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.GRAMMAR_EXPLANATION,
      confidence: 0.9,
      reason: 'grammar_pattern',
    }
  }

  if (!/\b(tra tu|tu vung|giai thich tu)\b/.test(normalized)
    && containsChinese
    && chineseCount >= 3
    && /(nghia la gi|nghia gi|la gi|co nghia gi)/.test(normalized)) {
    return {
      intent: PANDA_INTENTS.BASIC_TRANSLATION,
      confidence: 0.9,
      reason: 'chinese_phrase_meaning',
    }
  }
  /**
   * FIX QUAN TRỌNG:
   * Vocabulary phải được check trước translation cho nhóm câu:
   * - "tra từ ..."
   * - "từ vựng ..."
   * - "X tiếng Trung là gì"
   * - "X nghĩa là gì"
   *
   * Lỗi cũ:
   * TRANSLATION_PATTERNS chạy trước, nên một số câu có "tiếng Trung"
   * bị đẩy sang BASIC_TRANSLATION.
   */
  if (isExplicitVocabularyRequest(normalized)) {
    return {
      intent: PANDA_INTENTS.VOCABULARY_LOOKUP,
      confidence: 0.88,
      reason: 'vocabulary_pattern',
    }
  }

  /**
   * FIX:
   * Translation chỉ chạy sau khi đã loại các câu tra từ rõ ràng.
   *
   * Ví dụ đúng translation:
   * - "dịch câu tôi thích uống nước"
   * - "dịch sang tiếng Trung: tôi thích uống sữa đậu nành"
   */
  if (isExplicitTranslationRequest(normalized)) {
    return {
      intent: PANDA_INTENTS.BASIC_TRANSLATION,
      confidence: 0.94,
      reason: 'translation_pattern',
    }
  }

  if (isControlledTranslationCandidate(message)) {
    return {
      intent: PANDA_INTENTS.BASIC_TRANSLATION,
      confidence: 0.86,
      reason: 'controlled_short_sentence',
    }
  }

  /**
   * Giữ logic cũ:
   * Một cụm/câu tiếng Trung dài + "nghĩa là gì" thường là dịch nghĩa cả câu,
   * không phải tra một từ đơn.
   *
   * Ví dụ:
   * - "我喜欢喝茶 nghĩa là gì"
   *
   * Tuy nhiên block này đặt sau vocabulary request rõ ràng,
   * để câu "giải thích từ 你好" vẫn là vocabulary.
   */
  if (containsChinese && chineseCount >= 3 && /(nghia la gi|nghia gi|la gi)/.test(normalized)) {
    return {
      intent: PANDA_INTENTS.BASIC_TRANSLATION,
      confidence: 0.9,
      reason: 'chinese_phrase_meaning',
    }
  }

  /**
   * Nếu input có chữ Trung nhưng không có command rõ ràng,
   * mặc định coi là tra từ/cụm từ.
   *
   * Ví dụ:
   * - "茶"
   * - "你好"
   */
  if (containsChinese) {
    return {
      intent: PANDA_INTENTS.VOCABULARY_LOOKUP,
      confidence: 0.8,
      reason: 'chinese_text',
    }
  }

  /**
   * Mixed-language detection chạy sau explicit vocabulary/translation.
   *
   * Ví dụ:
   * - "我喜欢an dau hu chien"
   *
   * Engine chưa xử lý chắc nhóm này nên router sẽ safe fallback/log gap.
   */
  if (mixedLanguage && (matchesAny(normalized, TRANSLATION_PATTERNS) || chineseCount >= 1)) {
    return {
      intent: PANDA_INTENTS.MIXED_LANGUAGE_TRANSLATION,
      confidence: 0.9,
      reason: 'mixed_language_detected',
    }
  }

  if (matchesAny(normalized, DIALOGUE_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.DIALOGUE_GENERATION,
      confidence: 0.95,
      reason: 'dialogue_pattern',
    }
  }

  if (matchesAny(normalized, REVIEW_PATTERNS)) {
    return {
      intent: PANDA_INTENTS.REVIEW_SUGGESTION,
      confidence: 0.92,
      reason: 'review_pattern',
    }
  }

  if (!containsChinese && !mixedLanguage && normalized.split(/\\s+/).filter(Boolean).length <= 4) {
    return {
      intent: PANDA_INTENTS.VOCABULARY_LOOKUP,
      confidence: 0.72,
      reason: 'short_vietnamese_vocabulary_candidate',
    }
  }

  return {
    intent: PANDA_INTENTS.GENERAL_LEARNING_HELP,
    confidence: 0.55,
    reason: 'default_learning_help',
  }
}

export function isChineseLearningIntent(intent) {
  return ![PANDA_INTENTS.OUT_OF_SCOPE].includes(intent)
}
