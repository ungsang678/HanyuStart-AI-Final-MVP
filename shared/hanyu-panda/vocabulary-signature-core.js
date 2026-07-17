export const OFFICIAL_VOCABULARY_SIGNATURE_VERSION = 2

const FNV64_OFFSET_BASIS = 0xcbf29ce484222325n
const FNV64_PRIME = 0x100000001b3n
const UINT64_MASK = 0xffffffffffffffffn
const CONTROL_CHARACTER_RE = /[\u0000-\u001f\u007f]/g

function normalizeSignaturePart(value = '') {
  return String(value ?? '')
    .normalize('NFC')
    .replace(CONTROL_CHARACTER_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Tạo unique key cho một vocabulary chính thức.
 *
 * FIX P0 - duplicate publish:
 * - Không dùng query của learner hoặc từng lookup alias làm unique key.
 * - Dùng Chữ Hán + nghĩa tiếng Việt đã được admin duyệt.
 * - Cùng một từ được tra bằng pinyin/alias khác nhau vẫn trỏ về một signature.
 */
export function buildOfficialVocabularySignature({
  hanzi = '',
  meaningVi = '',
} = {}) {
  const hanziKey = normalizeSignaturePart(hanzi)
  const meaningViKey = normalizeSignaturePart(meaningVi)
    .toLocaleLowerCase('vi-VN')

  if (!hanziKey) {
    throw new Error('Official vocabulary signature requires hanzi.')
  }

  if (!meaningViKey) {
    throw new Error('Official vocabulary signature requires meaningVi.')
  }

  const signatureKey = [
    `v${OFFICIAL_VOCABULARY_SIGNATURE_VERSION}`,
    `zh:${hanziKey}`,
    `vi:${meaningViKey}`,
  ].join('|')

  return {
    id: getOfficialVocabularySignatureId(signatureKey),
    signatureVersion: OFFICIAL_VOCABULARY_SIGNATURE_VERSION,
    signatureKey,
    hanziKey,
    meaningViKey,
  }
}

/**
 * Search aliases chỉ dùng cho lookup/backfill, không dùng làm hard uniqueness.
 */
export function buildOfficialVocabularySignatureKeys(lookup = {}) {
  const lookupKeys = Array.isArray(lookup.lookupKeys)
    ? lookup.lookupKeys
    : []

  return [...new Set([
    ...(lookup.zhKeys || []).map((value) => `zh:${value}`),
    ...(lookup.viAccentedKeys || []).map((value) => `vi:${value}`),
    ...lookupKeys.filter((value) => (
      String(value || '').startsWith('zh:')
      || String(value || '').startsWith('vi:')
    )),
  ]
    .map(normalizeSignaturePart)
    .filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'vi'))
}

export function hashOfficialVocabularySignature(value = '') {
  let hash = FNV64_OFFSET_BASIS

  for (const character of normalizeSignaturePart(value)) {
    hash ^= BigInt(character.codePointAt(0))
    hash = (hash * FNV64_PRIME) & UINT64_MASK
  }

  return hash.toString(16).padStart(16, '0')
}

export function getOfficialVocabularySignatureId(signatureKey = '') {
  const normalizedKey = normalizeSignaturePart(signatureKey)

  if (!normalizedKey) {
    throw new Error('Vocabulary signature key is required.')
  }

  return `vocab_signature_${hashOfficialVocabularySignature(normalizedKey)}`
}

export const __test__ = {
  normalizeSignaturePart,
}
