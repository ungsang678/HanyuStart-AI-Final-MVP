// Shared text normalizer for the Hanyu Panda offline engine.
// Reusable by all services: knowledge index, entity service, translation, etc.

const VIETNAMESE_DIACRITIC_MAP = Object.freeze({
  à: 'a', á: 'a', ả: 'a', ã: 'a', ạ: 'a',
  ă: 'a', ằ: 'a', ắ: 'a', ẳ: 'a', ẵ: 'a', ặ: 'a',
  â: 'a', ầ: 'a', ấ: 'a', ẩ: 'a', ẫ: 'a', ậ: 'a',
  è: 'e', é: 'e', ẻ: 'e', ẽ: 'e', ẹ: 'e',
  ê: 'e', ề: 'e', ế: 'e', ể: 'e', ễ: 'e', ệ: 'e',
  ì: 'i', í: 'i', ỉ: 'i', ĩ: 'i', ị: 'i',
  ò: 'o', ó: 'o', ỏ: 'o', õ: 'o', ọ: 'o',
  ô: 'o', ồ: 'o', ố: 'o', ổ: 'o', ỗ: 'o', ộ: 'o',
  ơ: 'o', ờ: 'o', ớ: 'o', ở: 'o', ỡ: 'o', ợ: 'o',
  ù: 'u', ú: 'u', ủ: 'u', ũ: 'u', ụ: 'u',
  ư: 'u', ừ: 'u', ứ: 'u', ử: 'u', ữ: 'u', ự: 'u',
  ỳ: 'y', ý: 'y', ỷ: 'y', ỹ: 'y', ỵ: 'y',
  đ: 'd',
})

const CHINESE_TEXT_RE = /[\u4e00-\u9fff]+/g
const LATIN_TEXT_RE = /[a-zA-Z]+/g

const LEARNER_SPELLING_RULES = Object.freeze([
  { from: /\ban dau hu chien\b/g, to: 'ăn đậu hũ chiên' },
  { from: /\ban dau hu\b/g, to: 'ăn đậu hũ' },
  { from: /\bdau hu chien\b/g, to: 'đậu hũ chiên' },
  { from: /\bdau hu\b/g, to: 'đậu hũ' },
  { from: /\btieng trung\b/g, to: 'tiếng trung' },
  { from: /\bla gi\b/g, to: 'là gì' },
  { from: /\btau hu\b/g, to: 'tàu hũ' },
  { from: /\btoi thich\b/g, to: 'tôi thích' },
  { from: /\bxin chao\b/g, to: 'xin chào' },
])

export function getDiacriticMap() {
  return VIETNAMESE_DIACRITIC_MAP
}

export function hasChineseText(value = '') {
  return CHINESE_TEXT_RE.test(String(value))
}

export function extractChineseTexts(value = '') {
  return String(value).match(CHINESE_TEXT_RE) || []
}

export function hasLatinText(value = '') {
  return LATIN_TEXT_RE.test(String(value))
}

export function normalizeCommonLearnerSpelling(value = '') {
  let text = String(value || '')
  for (const rule of LEARNER_SPELLING_RULES) {
    text = text.replace(rule.from, rule.to)
  }
  return text
}

// Strip Vietnamese diacritics for consistent matching. E.g. "đậu hũ" → "dau hu".
export function stripVietnameseTones(value = '') {
  return normalizeCommonLearnerSpelling(value).replace(
    /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/g,
    (char) => VIETNAMESE_DIACRITIC_MAP[char] || char,
  )
}

// Normalize Vietnamese text: lowercase, strip diacritics, collapse punctuation
// and whitespace. Used for matching user input against stored Vietnamese keys.
export function normalizePandaText(value = '') {
  return normalizeCommonLearnerSpelling(value)
    .toLowerCase()
    .trim()
    .replace(
      /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/g,
      (char) => VIETNAMESE_DIACRITIC_MAP[char] || char,
    )
    .replace(/[“”‘’]/g, '"')
    .replace(/[，。！？、；：,.!?;:()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Normalize Chinese text: strip punctuation, whitespace, keep only characters
// and letters (useful for hanzi matching).
export function normalizeChineseText(value = '') {
  return String(value)
    .replace(/[\s，。！？、；：,.!?;:()[\]{}"'“”‘’]/g, '')
    .trim()
}

// Tokenize by whitespace (used for word-boundary matching).
export function tokenizePandaText(value = '') {
  return String(value).split(/\s+/).filter(Boolean)
}

// Word-boundary (token) match for safe Vietnamese substring search.
export function isWordLikeMatch(haystack, needle) {
  const haystackTokens = tokenizePandaText(haystack)
  const needleTokens = tokenizePandaText(needle)
  if (needleTokens.length === 0) return false
  if (needleTokens.length > haystackTokens.length) return false

  for (let i = 0; i + needleTokens.length <= haystackTokens.length; i += 1) {
    let matches = true
    for (let j = 0; j < needleTokens.length; j += 1) {
      if (haystackTokens[i + j] !== needleTokens[j]) {
        matches = false
        break
      }
    }
    if (matches) return true
  }
  return false
}
