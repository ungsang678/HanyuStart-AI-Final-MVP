// Shared text normalizer for the Hanyu Panda engine.
//
// Quy tắc quan trọng:
// - Vietnamese accented text là nguồn nghĩa chính.
// - No-tone text chỉ là khóa phụ cho command, alias và index.
// - Không được ghi đè query có dấu bằng query không dấu.

const VIETNAMESE_DIACRITIC_MAP = Object.freeze({
  à: 'a',
  á: 'a',
  ả: 'a',
  ã: 'a',
  ạ: 'a',

  ă: 'a',
  ằ: 'a',
  ắ: 'a',
  ẳ: 'a',
  ẵ: 'a',
  ặ: 'a',

  â: 'a',
  ầ: 'a',
  ấ: 'a',
  ẩ: 'a',
  ẫ: 'a',
  ậ: 'a',

  è: 'e',
  é: 'e',
  ẻ: 'e',
  ẽ: 'e',
  ẹ: 'e',

  ê: 'e',
  ề: 'e',
  ế: 'e',
  ể: 'e',
  ễ: 'e',
  ệ: 'e',

  ì: 'i',
  í: 'i',
  ỉ: 'i',
  ĩ: 'i',
  ị: 'i',

  ò: 'o',
  ó: 'o',
  ỏ: 'o',
  õ: 'o',
  ọ: 'o',

  ô: 'o',
  ồ: 'o',
  ố: 'o',
  ổ: 'o',
  ỗ: 'o',
  ộ: 'o',

  ơ: 'o',
  ờ: 'o',
  ớ: 'o',
  ở: 'o',
  ỡ: 'o',
  ợ: 'o',

  ù: 'u',
  ú: 'u',
  ủ: 'u',
  ũ: 'u',
  ụ: 'u',

  ư: 'u',
  ừ: 'u',
  ứ: 'u',
  ử: 'u',
  ữ: 'u',
  ự: 'u',

  ỳ: 'y',
  ý: 'y',
  ỷ: 'y',
  ỹ: 'y',
  ỵ: 'y',

  đ: 'd',
})

const VIETNAMESE_DIACRITIC_RE =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứựửữỳýỷỹỵđ]/g

// Regex test không được dùng flag "g", tránh lỗi lastIndex.
const CHINESE_TEXT_TEST_RE = /[\u4e00-\u9fff]/u
const CHINESE_TEXT_MATCH_RE = /[\u4e00-\u9fff]+/gu
const LATIN_TEXT_TEST_RE = /[A-Za-zÀ-ỹĐđ]/u

const PUNCTUATION_RE =
  /[，。！？、；：,.!?;:()[\]{}]/g

const QUOTE_RE = /[“”‘’]/g

/**
 * Các rule này chỉ giữ để tương thích logic cũ.
 *
 * Canonical query không được áp dụng tự động các rule này,
 * vì chúng có thể tự đoán nghĩa của input người dùng.
 */
const LEARNER_SPELLING_RULES = Object.freeze([
  {
    from: /\ban dau hu chien\b/g,
    to: 'ăn đậu hũ chiên',
  },
  {
    from: /\ban dau hu\b/g,
    to: 'ăn đậu hũ',
  },
  {
    from: /\bdau hu chien\b/g,
    to: 'đậu hũ chiên',
  },
  {
    from: /\bdau hu\b/g,
    to: 'đậu hũ',
  },
  {
    from: /\btieng trung\b/g,
    to: 'tiếng trung',
  },
  {
    from: /\bla gi\b/g,
    to: 'là gì',
  },
  {
    from: /\btau hu\b/g,
    to: 'tàu hũ',
  },
  {
    from: /\btoi thich\b/g,
    to: 'tôi thích',
  },
  {
    from: /\bxin chao\b/g,
    to: 'xin chào',
  },
])

function toNfcString(value = '') {
  return String(value ?? '').normalize('NFC')
}

function normalizeSpacingAndPunctuation(value = '') {
  return String(value)
    .replace(QUOTE_RE, '"')
    .replace(PUNCTUATION_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function getDiacriticMap() {
  return VIETNAMESE_DIACRITIC_MAP
}

export function normalizePandaNfcText(value = '') {
  return toNfcString(value)
}

export function hasChineseText(value = '') {
  return CHINESE_TEXT_TEST_RE.test(
    toNfcString(value),
  )
}

export function extractChineseTexts(value = '') {
  return toNfcString(value)
    .match(CHINESE_TEXT_MATCH_RE) || []
}

export function hasLatinText(value = '') {
  return LATIN_TEXT_TEST_RE.test(
    toNfcString(value),
  )
}

export function normalizeCommonLearnerSpelling(
  value = '',
) {
  let text = toNfcString(value).toLowerCase()

  for (const rule of LEARNER_SPELLING_RULES) {
    text = text.replace(rule.from, rule.to)
  }

  return text
}

/**
 * Canonical Vietnamese normalization.
 *
 * Chỉ:
 * - Unicode NFC;
 * - lowercase;
 * - chuẩn hóa dấu câu;
 * - collapse whitespace.
 *
 * Không xóa dấu tiếng Việt.
 * Không tự sửa chính tả.
 */
export function normalizePandaAccentedText(
  value = '',
) {
  return normalizeSpacingAndPunctuation(
    toNfcString(value)
      .toLowerCase()
      .trim(),
  )
}

/**
 * Canonical exact-lookup key used by lesson-content indexes.
 *
 * Unlike normalizePandaText(), this function deliberately preserves
 * Vietnamese tone marks. No-tone matching is always stored as a secondary
 * key so an accented query can never be silently rewritten.
 */
export function normalizeLookupText(value = '') {
  return normalizePandaAccentedText(value)
}

/**
 * Pinyin lookup key. Tone marks and punctuation are normalized only for the
 * secondary pinyin index; the original pinyin remains untouched for display.
 */
export function normalizePinyinLookupText(value = '') {
  return toNfcString(value)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ü/giu, 'v')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Loại bỏ dấu tiếng Việt.
 *
 * Kết quả chỉ được dùng làm:
 * - alias key;
 * - command matching key;
 * - no-tone index.
 */
export function stripVietnameseTones(
  value = '',
) {
  return toNfcString(value)
    .toLowerCase()
    .replace(
      VIETNAMESE_DIACRITIC_RE,
      (char) => VIETNAMESE_DIACRITIC_MAP[char] || char,
    )
}

/**
 * Tạo khóa không dấu.
 *
 * applyLearnerSpelling mặc định false để canonical query
 * không tự đoán nội dung người dùng.
 */
export function normalizePandaNoToneText(
  value = '',
  {
    applyLearnerSpelling = false,
  } = {},
) {
  const prepared = applyLearnerSpelling
    ? normalizeCommonLearnerSpelling(value)
    : toNfcString(value).toLowerCase()

  return normalizeSpacingAndPunctuation(
    stripVietnameseTones(prepared),
  )
}

/**
 * Legacy compatibility alias.
 *
 * Các module cũ hiện đang kỳ vọng normalizePandaText()
 * trả về chuỗi không dấu.
 *
 * Code canonical query mới phải dùng rõ:
 * - normalizePandaAccentedText()
 * - normalizePandaNoToneText()
 */
export function normalizePandaText(value = '') {
  return normalizePandaNoToneText(
    value,
    {
      applyLearnerSpelling: true,
    },
  )
}

export function hasVietnameseToneMarks(
  value = '',
) {
  const accented =
    normalizePandaAccentedText(value)

  if (!accented) {
    return false
  }

  return accented
    !== normalizePandaNoToneText(accented)
}

/**
 * Chuẩn hóa chuỗi chứa Hanzi.
 */
export function normalizeChineseText(
  value = '',
) {
  return toNfcString(value)
    .replace(
      /[\s，。！？、；：,.!?;:()[\]{}"'“”‘’]/g,
      '',
    )
    .trim()
}

/**
 * Tokenize theo khoảng trắng.
 *
 * Caller phải quyết định trước:
 * - tokenize chuỗi có dấu;
 * - hoặc tokenize no-tone key.
 */
export function tokenizePandaText(
  value = '',
) {
  return String(value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * So khớp theo token boundary.
 */
export function isWordLikeMatch(
  haystack,
  needle,
) {
  const haystackTokens =
    tokenizePandaText(haystack)

  const needleTokens =
    tokenizePandaText(needle)

  if (needleTokens.length === 0) {
    return false
  }

  if (
    needleTokens.length
    > haystackTokens.length
  ) {
    return false
  }

  for (
    let index = 0;
    index + needleTokens.length
      <= haystackTokens.length;
    index += 1
  ) {
    let matches = true

    for (
      let subIndex = 0;
      subIndex < needleTokens.length;
      subIndex += 1
    ) {
      if (
        haystackTokens[index + subIndex]
        !== needleTokens[subIndex]
      ) {
        matches = false
        break
      }
    }

    if (matches) {
      return true
    }
  }

  return false
}