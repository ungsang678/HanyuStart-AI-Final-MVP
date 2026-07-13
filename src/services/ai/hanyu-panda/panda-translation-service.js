import { PANDA_INTERNAL_KNOWLEDGE } from './knowledge/panda-internal-knowledge.js'
import { createPandaAnswer } from './panda-answer-normalizer.js'
import { normalizePandaText, normalizeChineseText } from './knowledge/panda-knowledge-index.js'
import { findVocabularyForVietnameseObject } from './panda-dictionary-service.js'
import { findCuratedVocabularyByVietnamese } from './knowledge/panda-curated-overrides.js'

const NAME_MAP = Object.freeze({
  an: '安',
  'tiểu minh': '小明',
  'xiao ming': '小明',
  'minh': '明',
  'lan': '兰',
  'hoa': '花',
  'mai': '梅',
  'tuan': '俊',
  'hung': '雄',
  'linh': '玲',
})

const NAME_TO_HANZI = Object.freeze({
  ...NAME_MAP,
  'an': '安',
  'tiểu minh': '小明',
  'xiao ming': '小明',
  'minh': '明',
  'lan': '兰',
  'hoa': '花',
  'mai': '梅',
  'tuan': '俊',
  'hung': '雄',
  'linh': '玲',
})

// Lightweight phrase map. NOT a full dictionary. Used only as a soft fallback
// when an exact template / pattern does not match.
const VI_TO_ZH_PHRASES = Object.freeze({
  'hôm nay': '今天',
  'tôi': '我',
  'bạn': '你',
  'nên': '应该',
  'ăn': '吃',
  'uống': '喝',
  'gì': '什么',
  'muốn': '想',
  'học': '学习',
  'thích': '喜欢',
  'tiếng trung': '汉语',
  'trung quốc': '中国',
  'nước': '水',
  'trà': '茶',
  'táo': '苹果',
  'cơm': '米饭',
  'trường học': '学校',
})

const ZH_TO_VI_PHRASES = Object.freeze({
  '我喜欢': 'Tôi thích',
  '汉语': 'tiếng Trung',
  '中国': 'Trung Quốc',
  '我叫': 'Tôi tên là',
  '学生': 'học sinh',
  '是': 'là',
  '我': 'Tôi',
})

// Normalized lookups so they match the diacritic-stripped user input.
const VI_TO_ZH_PHRASES_NORM = Object.freeze(
  Object.fromEntries(Object.entries(VI_TO_ZH_PHRASES).map(([key, value]) => [normalizePandaText(key), value])),
)

const ZH_TO_VI_PHRASES_NORM = Object.freeze(
  Object.fromEntries(Object.entries(ZH_TO_VI_PHRASES).map(([key, value]) => [normalizeChineseText(key), value])),
)

const SORTED_VI_KEYS_NORM = Object.keys(VI_TO_ZH_PHRASES_NORM)
  .sort((a, b) => b.split(' ').length - a.split(' ').length || b.length - a.length)

const SORTED_ZH_KEYS_NORM = Object.keys(ZH_TO_VI_PHRASES_NORM)
  .sort((a, b) => b.length - a.length)

const MEANING_SUFFIX_RE = /\s*(nghia la gi|nghia gi|la gi)\s*\??$/i

// Exact translations for the most common beginner sentences. Checked first.
const EXACT_VI_TO_ZH_RAW = Object.freeze({
  'tôi tên là an': '我叫安。',
  'hôm nay tôi nên ăn gì': '我今天应该吃什么？',
  'tôi muốn uống nước': '我想喝水。',
  'bạn có thích tiếng trung không': '你喜欢汉语吗？',
  'tôi học tiếng trung hôm nay': '我今天学习汉语。',
  'tôi muốn học tiếng trung': '我想学习汉语。',
  'tôi thích tiếng trung': '我喜欢汉语。',
  'tôi thích uống trà': '我喜欢喝茶。',
  'tôi là học sinh': '我是学生。',
})

const EXACT_ZH_TO_VI = Object.freeze({
  '我喜欢中国': 'Tôi thích Trung Quốc.',
  '我喜欢汉语': 'Tôi thích tiếng Trung.',
  '我喜欢喝茶': 'Tôi thích uống trà.',
  '我叫安': 'Tôi tên là An.',
  '我是学生': 'Tôi là học sinh.',
})

// Normalize the Vietnamese keys so they match the normalized user input.
const EXACT_VI_TO_ZH = Object.freeze(
  Object.fromEntries(
    Object.entries(EXACT_VI_TO_ZH_RAW).map(([key, value]) => [normalizePandaText(key), value]),
  ),
)


const VI_SUBJECTS = Object.freeze({
  toi: { zh: '我', vi: 'Tôi', pinyin: 'Wǒ' },
  ban: { zh: '你', vi: 'Bạn', pinyin: 'Nǐ' },
  minh: { zh: '我', vi: 'Tôi', pinyin: 'Wǒ' },
  'chung toi': { zh: '我们', vi: 'Chúng tôi', pinyin: 'Wǒmen' },
})

const VI_OBJECTS = Object.freeze({
  tra: { zh: '茶', vi: 'trà', pinyin: 'chá' },
  nuoc: { zh: '水', vi: 'nước', pinyin: 'shuǐ' },
  'ca phe': { zh: '咖啡', vi: 'cà phê', pinyin: 'kāfēi' },
  'tra sua': { zh: '奶茶', vi: 'trà sữa', pinyin: 'nǎichá' },
})

const ZH_OBJECTS = Object.freeze({
  茶: { vi: 'trà', pinyin: 'chá' },
  水: { vi: 'nước', pinyin: 'shuǐ' },
  咖啡: { vi: 'cà phê', pinyin: 'kāfēi' },
  奶茶: { vi: 'trà sữa', pinyin: 'nǎichá' },
})

const TRANSLATION_FALLBACK_TIPS = Object.freeze([
  'Hãy gửi câu thật ngắn, ví dụ: “Tôi thích tiếng Trung”.',
  'Thử hỏi: Dịch “Tôi tên là An”',
  'Thử hỏi: Dịch “Tôi muốn uống nước”',
])

function cleanTranslationInput(text, direction) {
  const source = direction === 'zh_to_vi' ? normalizeChineseText(text) : normalizePandaText(text)
  return source
    .replace(/^dich\s+/, '')
    .replace(/^translate\s+/, '')
    .replace(/\s+sang tieng trung$/, '')
    .replace(/\s+sang tieng viet$/, '')
    .trim()
}

function getTranslationTarget({ entities, message }) {
  const raw = entities.translationText
    || entities.translationFallback
    || entities.quotedText
    || entities.primaryChineseTerm
    || entities.vietnameseText
    || message
  return String(raw).replace(MEANING_SUFFIX_RE, '').trim()
}

function splitPattern(pattern, direction) {
  const raw = String(pattern || '')
  const token = raw.includes('{name}') ? '{name}' : raw.includes('{object}') ? '{object}' : null
  if (!token) {
    return { exact: direction === 'zh_to_vi' ? normalizeChineseText(raw) : normalizePandaText(raw) }
  }

  const placeholder = token === '{name}' ? 'PANDANAME' : 'PANDAOBJECT'
  const rawWithPlaceholder = raw.replace(token, placeholder)
  const normalized = direction === 'zh_to_vi' ? normalizeChineseText(rawWithPlaceholder) : normalizePandaText(rawWithPlaceholder)
  const normalizedPlaceholder = direction === 'zh_to_vi' ? placeholder : normalizePandaText(placeholder)
  const [prefix, suffix] = normalized.split(normalizedPlaceholder)
  return { token, prefix: prefix || '', suffix: suffix || '' }
}

function matchTemplate(input, pattern, direction) {
  const cleanedInput = cleanTranslationInput(input, direction)
  const parts = splitPattern(pattern, direction)

  if (parts.exact) return cleanedInput === parts.exact ? {} : null
  if (!cleanedInput.startsWith(parts.prefix) || !cleanedInput.endsWith(parts.suffix)) return null

  const value = cleanedInput.slice(parts.prefix.length, cleanedInput.length - parts.suffix.length).trim()
  if (!value) return null
  return parts.token === '{name}' ? { name: value } : { object: value }
}

function resolveNameToHanzi(value = '') {
  const key = normalizePandaText(value)
  if (NAME_TO_HANZI[key]) return NAME_TO_HANZI[key]

  const entry = PANDA_INTERNAL_KNOWLEDGE.hanzi.find(
    (h) => normalizePandaText(h.char) === key || normalizePandaText(h.meaningVi) === key
  )
  if (entry) return entry.char

  const vocabEntry = PANDA_INTERNAL_KNOWLEDGE.vocabulary.find(
    (v) => normalizePandaText(v.hanzi) === key || normalizePandaText(v.meaningVi) === key
  )
  return vocabEntry?.hanzi || null
}

function formatNameParam(value = '') {
  return String(value)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b[a-zà-ỹ]/gi, (char) => char.toLocaleUpperCase('vi-VN'))
}

function fillTemplate(template, params = {}) {
  return String(template)
    .replaceAll('{name}', params.name ? formatNameParam(params.name) : '')
    .replaceAll('{object}', params.object || '')
}

function resolveVietnameseObjectToChinese(objectText) {
  const normalized = normalizePandaText(objectText)
  const curated = findCuratedVocabularyByVietnamese(normalized)
  if (curated.length) return curated[0].hanzi

  const entry = findVocabularyForVietnameseObject(objectText)
  // Return null when the object cannot be safely resolved. Callers must fall
  // through to a safe decomposition / fallback instead of emitting raw mixed
  // Vietnamese text inside a Chinese template.
  return entry?.hanzi || null
}

// True when text mixes CJK characters with Latin/Vietnamese words. Natural
// Chinese output must never contain Latin Vietnamese text.
function containsMixedScriptContamination(text = '') {
  const value = String(text)
  const hasCJK = /[一-鿿]/.test(value)
  const latinWords = value.match(/[A-Za-zÀ-ỹ]+/g) || []
  return hasCJK && latinWords.length > 0
}

function resolveChineseObjectToVietnamese(objectText) {
  const entry = PANDA_INTERNAL_KNOWLEDGE.vocabulary.find((item) => normalizeChineseText(item.hanzi) === normalizeChineseText(objectText))
  return entry?.meaningVi || objectText
}

function tryMatchPattern(input, pattern) {
  const direction = pattern.direction
  const sourcePattern = direction === 'zh_to_vi' ? pattern.zhPattern : pattern.viPattern
  const params = matchTemplate(input, sourcePattern, direction)
  if (!params) return null

  if (params.object) {
    params.object = direction === 'vi_to_zh'
      ? resolveVietnameseObjectToChinese(params.object)
      : resolveChineseObjectToVietnamese(params.object)

    // An unresolved Vietnamese object means we cannot safely fill the template.
    // Return null so the caller falls through to decomposition / fallback
    // instead of emitting a broken mixed or empty translation.
    if (params.object == null) return null
  }

  let nameResolved = false
  if (params.name && direction === 'vi_to_zh') {
    const resolved = resolveNameToHanzi(params.name)
    if (resolved) {
      params.name = resolved
      nameResolved = true
    }
  }

  return { ...params, nameResolved }
}

function buildTranslationAnswer({
  sourceText,
  translated,
  explanation,
  examples = [],
  tips = [],
  source,
  fallbackUsed = false,
  pinyin = '',
  keyVocabulary = [],
  grammarNotes = [],
}) {
  // Reject broken mixed Chinese + Latin output. If the resolved translation is
  // contaminated, downgrade to a safe fallback so callers fall through instead
  // of returning a malformed answer.
  const contaminated = !fallbackUsed && containsMixedScriptContamination(translated)
  const isFallback = fallbackUsed || contaminated

  return createPandaAnswer({
    ok: !isFallback,
    type: 'translation',
    intent: 'basic_translation',
    source,
    confidence: isFallback ? 'low' : 'high',
    title: isFallback ? 'Gợi ý dịch từ Hanyu Panda' : 'Dịch câu cơ bản',
    intro: `Kết quả: ${translated}`,
    answer: explanation || (isFallback
      ? 'Mình chưa dịch chắc chắn toàn bộ câu, nhưng có thể tách giúp bạn một số từ / cụm từ bên dưới.'
      : 'Đây là bản dịch theo mẫu câu beginner của Hanyu Panda.'),
    pinyin,
    cards: [
      { label: 'Câu gốc', value: sourceText },
      { label: 'Bản dịch', value: translated },
    ],
    examples,
    tips: tips || TRANSLATION_FALLBACK_TIPS,
    fallbackUsed: isFallback,
    data: {
      sourceText,
      translated,
      pinyin,
      keyVocabulary,
      grammarNotes,
    },
  })
}

function decomposeViToZh(text) {
  const words = normalizePandaText(text).split(/\s+/).filter(Boolean)
  const mapped = []
  const unmapped = []
  let i = 0

  while (i < words.length) {
    const two = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : null
    if (two && VI_TO_ZH_PHRASES_NORM[two]) {
      mapped.push({ vi: two, zh: VI_TO_ZH_PHRASES_NORM[two] })
      i += 2
      continue
    }

    const one = words[i]
    if (VI_TO_ZH_PHRASES_NORM[one]) {
      mapped.push({ vi: one, zh: VI_TO_ZH_PHRASES_NORM[one] })
    } else if (NAME_MAP[one]) {
      mapped.push({ vi: one, zh: NAME_MAP[one] })
    } else {
      unmapped.push(one)
    }
    i += 1
  }

  const translated = mapped.map((item) => item.zh).join('')
  return { translated, mapped, unmapped }
}

function decomposeZhToVi(text) {
  let working = text
  const mapped = []

  for (const key of SORTED_ZH_KEYS_NORM) {
    if (working.includes(key)) {
      mapped.push({ zh: key, vi: ZH_TO_VI_PHRASES_NORM[key] })
      working = working.split(key).join('')
    }
  }

  const unmapped = [...working].filter((char) => char.trim())
  const translated = mapped.map((item) => item.vi).join(' ')
  return { translated: translated.trim(), mapped, unmapped }
}

function findVietnameseSubject(text = '') {
  return Object.entries(VI_SUBJECTS).find(([key]) => text === key || text.startsWith(`${key} `)) || null
}

function findVietnameseObject(text = '') {
  const key = normalizePandaText(text)
  return VI_OBJECTS[key] || null
}

function resolveVietnameseObjectPhrase(text = '') {
  const normalized = normalizePandaText(text)
  const measure = normalized.match(/^(mot)\s+(coc)\s+(.+)$/)
  const object = findVietnameseObject(measure ? measure[3] : normalized)
  if (!object) return null

  return {
    ...object,
    measureZh: measure ? '一杯' : '',
    measurePinyin: measure ? 'yì bēi' : '',
    measureVi: measure ? 'một cốc' : '',
  }
}

function buildControlledViTranslation(sourceText) {
  let normalized = normalizePandaText(sourceText)
  if (!normalized) return null

  let timePrefix = ''
  let timePinyin = ''
  if (normalized.startsWith('hom nay ')) {
    timePrefix = '今天'
    timePinyin = 'Jīntiān'
    normalized = normalized.slice('hom nay '.length)
  }

  const subjectMatch = findVietnameseSubject(normalized)
  if (!subjectMatch) return null
  const [subjectKey, subject] = subjectMatch
  let predicate = normalized.slice(subjectKey.length).trim()

  const build = ({ zhPredicate, pinyinPredicate, explanation, keyVocabulary, grammarNotes }) => {
    const translated = `${timePrefix}${subject.zh}${zhPredicate}${/[。！？?!]$/.test(zhPredicate) ? '' : '。'}`
    const pinyin = [timePinyin, subject.pinyin, pinyinPredicate].filter(Boolean).join(' ')
    return buildTranslationAnswer({
      sourceText,
      translated,
      pinyin,
      source: 'template',
      explanation,
      keyVocabulary,
      grammarNotes,
      examples: [{ vi: sourceText, zh: translated, pinyin }],
    })
  }

  if (predicate === 'di hoc') {
    return build({
      zhPredicate: '去上学',
      pinyinPredicate: 'qù shàngxué',
      explanation: 'Mẫu thời gian + chủ ngữ + 去上学 diễn tả “hôm nay tôi đi học”.',
      keyVocabulary: [{ vi: 'đi học', zh: '去上学' }],
      grammarNotes: ['Thời gian thường đứng trước chủ ngữ trong câu tiếng Trung ngắn.'],
    })
  }

  const negativeLike = predicate.match(/^khong thich\s+(.+)$/)
  if (negativeLike) {
    const object = findVietnameseObject(negativeLike[1])
    if (!object) return null
    return build({
      zhPredicate: `不喜欢${object.zh}`,
      pinyinPredicate: `bù xǐhuan ${object.pinyin}`,
      explanation: 'Phủ định 不 đứng trước động từ 喜欢.',
      keyVocabulary: [{ vi: negativeLike[1], zh: object.zh }],
      grammarNotes: ['不 + 喜欢 + tân ngữ'],
    })
  }

  const likeDrink = predicate.match(/^thich uong\s+(.+)$/)
  if (likeDrink) {
    const object = findVietnameseObject(likeDrink[1])
    if (!object) return null
    return build({
      zhPredicate: `喜欢喝${object.zh}`,
      pinyinPredicate: `xǐhuan hē ${object.pinyin}`,
      explanation: 'Giữ động từ 喝 để diễn tả hành động uống.',
      keyVocabulary: [{ vi: 'uống', zh: '喝' }, { vi: likeDrink[1], zh: object.zh }],
      grammarNotes: ['喜欢 + 喝 + tân ngữ'],
    })
  }

  const want = predicate.match(/^muon\s+(mua|uong|hoc)\s+(.+)$/)
  if (want) {
    const verb = {
      mua: { zh: '买', pinyin: 'mǎi' },
      uong: { zh: '喝', pinyin: 'hē' },
      hoc: { zh: '学习', pinyin: 'xuéxí' },
    }[want[1]]
    const object = resolveVietnameseObjectPhrase(want[2])
    if (!verb || !object) return null
    return build({
      zhPredicate: `想${verb.zh}${object.measureZh}${object.zh}`,
      pinyinPredicate: `xiǎng ${verb.pinyin}${object.measurePinyin ? ' ' + object.measurePinyin : ''} ${object.pinyin}`,
      explanation: object.measureZh
        ? 'Dùng 想 + động từ + 一杯 + đồ uống để giữ đúng lượng từ.'
        : 'Muốn làm một việc dùng 想 + động từ + tân ngữ.',
      keyVocabulary: [{ vi: want[1], zh: verb.zh }, { vi: want[2], zh: `${object.measureZh}${object.zh}` }],
      grammarNotes: [object.measureZh ? '想 + động từ + 一杯 + đồ uống' : '想 + động từ + tân ngữ'],
    })
  }

  return null
}

function buildControlledZhTranslation(sourceText) {
  const normalized = normalizeChineseText(sourceText).replace(/[。！？?!]/g, '')
  const subjectMap = { 我: 'Tôi', 你: 'Bạn', 他: 'Anh ấy', 她: 'Cô ấy', 我们: 'Chúng tôi' }

  const notYetMeal = normalized.match(/^(我|你|他|她|我们)还没吃饭$/)
  if (notYetMeal) {
    const subject = subjectMap[notYetMeal[1]]
    if (!subject) return null
    const translated = `${subject} vẫn chưa ăn cơm.`
    return buildTranslationAnswer({
      sourceText,
      translated,
      source: 'template',
      explanation: '还没 diễn tả việc vẫn chưa hoàn tất.',
      keyVocabulary: [{ zh: '还没', vi: 'vẫn chưa' }, { zh: '吃饭', vi: 'ăn cơm' }],
      grammarNotes: ['Chủ ngữ + 还没 + động từ/tân ngữ'],
      examples: [{ zh: sourceText, vi: translated, pinyin: 'Wǒ hái méi chīfàn.' }],
    })
  }

  const schoolQuestion = normalized.match(/^(我|你|他|她|我们)今天去学校吗$/)
  if (schoolQuestion) {
    const subject = subjectMap[schoolQuestion[1]]
    if (!subject) return null
    const translated = `Hôm nay ${subject.toLocaleLowerCase('vi-VN')} có đi học không?`
    return buildTranslationAnswer({
      sourceText,
      translated,
      source: 'template',
      explanation: '吗 biến câu trần thuật thành câu hỏi đúng/sai.',
      keyVocabulary: [{ zh: '今天', vi: 'hôm nay' }, { zh: '学校', vi: 'trường học' }],
      grammarNotes: ['Chủ ngữ + thời gian + động từ + tân ngữ + 吗'],
      examples: [{ zh: sourceText, vi: translated, pinyin: 'Nǐ jīntiān qù xuéxiào ma?' }],
    })
  }

  const milkTea = normalized.match(/^(我|你|他|她|我们)想买一杯(.+)$/)
  if (milkTea) {
    const subject = subjectMap[milkTea[1]]
    const object = ZH_OBJECTS[milkTea[2]]
    if (!subject || !object) return null
    const translated = `${subject} muốn mua một cốc ${object.vi}.`
    return buildTranslationAnswer({
      sourceText,
      translated,
      source: 'template',
      explanation: '想 + 买 diễn tả ý muốn mua; 一杯 dùng cho đồ uống.',
      keyVocabulary: [{ zh: '想', vi: 'muốn' }, { zh: '买', vi: 'mua' }, { zh: milkTea[2], vi: object.vi }],
      grammarNotes: ['想 + 买 + 一杯 + đồ uống'],
      examples: [{ zh: sourceText, vi: translated, pinyin: 'Wǒ xiǎng mǎi yì bēi nǎichá.' }],
    })
  }

  return null
}

function buildFriendlyTranslationFallback({ sourceText, direction }) {
  const decomposed = direction === 'vi_to_zh'
    ? decomposeViToZh(normalizePandaText(sourceText))
    : decomposeZhToVi(normalizeChineseText(sourceText))

  const knownParts = (direction === 'vi_to_zh' ? decomposed.mapped : decomposed.mapped)
    .map((item) => (direction === 'vi_to_zh' ? `- ${item.vi} = ${item.zh}` : `- ${item.zh} = ${item.vi}`))

  const intro = direction === 'vi_to_zh'
    ? `Câu này hơi vượt ngoài bộ mẫu dịch hiện tại của Hanyu Panda. Mình có thể tách giúp bạn:`
    : `Mình chưa dịch chắc chắn toàn bộ câu, nhưng tách được một số từ:`

  const answerLines = []
  if (knownParts.length) answerLines.push(knownParts.join('\n'))
  if (decomposed.unmapped.length) {
    answerLines.push(`Một số từ mình chưa có trong bộ mẫu: ${decomposed.unmapped.join(', ')}.`)
  }
  answerLines.push('Bạn có thể gửi câu ngắn hơn, ví dụ: “Tôi thích tiếng Trung”.')

  return buildTranslationAnswer({
    sourceText,
    translated: decomposed.translated || '(chưa đủ dữ liệu)',
    explanation: answerLines.join('\n\n'),
    source: 'fallback',
    fallbackUsed: true,
    tips: TRANSLATION_FALLBACK_TIPS,
  })
}

export function answerBasicTranslation({ message, entities }) {
  const direction = entities.translationDirection || (entities.containsChinese ? 'zh_to_vi' : 'vi_to_zh')
  const sourceText = getTranslationTarget({ entities, message })

  if (!sourceText) return null

  if (direction === 'vi_to_zh') {
    const normalizedSource = normalizePandaText(sourceText)
    if (EXACT_VI_TO_ZH[normalizedSource]) {
      return buildTranslationAnswer({
        sourceText,
        translated: EXACT_VI_TO_ZH[normalizedSource],
        source: 'template',
        examples: [{ vi: sourceText, zh: EXACT_VI_TO_ZH[normalizedSource], pinyin: '' }],
      })
    }
  } else {
    const normalizedSource = normalizeChineseText(sourceText)
    if (EXACT_ZH_TO_VI[normalizedSource]) {
      return buildTranslationAnswer({
        sourceText,
        translated: EXACT_ZH_TO_VI[normalizedSource],
        source: 'template',
        examples: [{ zh: sourceText, vi: EXACT_ZH_TO_VI[normalizedSource], pinyin: '' }],
      })
    }
  }

  const controlled = direction === 'vi_to_zh'
    ? buildControlledViTranslation(sourceText)
    : buildControlledZhTranslation(sourceText)
  if (controlled) return controlled

  const normalizedForComplexity = direction === 'vi_to_zh'
    ? normalizePandaText(sourceText)
    : normalizeChineseText(sourceText)
  const isComplexSentence = direction === 'vi_to_zh'
    && (normalizedForComplexity.split(/\s+/).filter(Boolean).length > 8 || /\b(nen|vi|nhung|mac du)\b/.test(normalizedForComplexity))
  if (isComplexSentence) {
    return buildTranslationAnswer({
      sourceText,
      translated: '',
      source: 'fallback',
      fallbackUsed: true,
      explanation: 'Câu này vượt ngoài phạm vi dịch câu ngắn. Hãy thử tách thành hai câu.',
      tips: ['Hãy giữ mỗi câu có một ý chính để Panda dịch chính xác hơn.'],
    })
  }

  // Pattern templates from generated dataset.
  const patterns = PANDA_INTERNAL_KNOWLEDGE.translationPatterns.filter((pattern) => pattern.direction === direction)
  for (const pattern of patterns) {
    const params = tryMatchPattern(sourceText, pattern)
    if (!params) continue

    const translated = direction === 'vi_to_zh'
      ? fillTemplate(pattern.zhTemplate, params)
      : fillTemplate(pattern.viTemplate, params)

    const tips = ['Hanyu Panda hiện dịch tốt nhất các mẫu câu beginner. Câu dài hoặc tự do sẽ được trả fallback an toàn.']
    if (params.name && !params.nameResolved && direction === 'vi_to_zh') {
      tips.push('Tên riêng chưa có trong dữ liệu có thể giữ nguyên dạng Latin.')
    }

    return buildTranslationAnswer({
      sourceText,
      translated,
      explanation: pattern.explanationVi,
      examples: pattern.examples || [],
      tips,
      source: 'template',
    })
  }

  // Phrase decomposition fallback (vi_to_zh) before giving up.
  if (direction === 'vi_to_zh') {
    const decomposed = decomposeViToZh(normalizePandaText(sourceText))
    if (decomposed.translated && decomposed.unmapped.length === 0) {
      return buildTranslationAnswer({
        sourceText,
        translated: decomposed.translated,
        explanation: 'Mình ghép được các từ vựng đã biết thành câu này.',
        source: 'template',
        tips: ['Bản dịch ghép từ có thể chưa tự nhiên 100%, nhưng đúng nghĩa các từ chính.'],
      })
    }
  }

  return buildFriendlyTranslationFallback({ sourceText, direction })
}
