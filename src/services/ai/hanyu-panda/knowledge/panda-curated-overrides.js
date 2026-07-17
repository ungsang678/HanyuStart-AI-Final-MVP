// Runtime curated vocabulary overlay for the Hanyu Panda internal engine.
// This file is hand-maintained and must stay valid UTF-8.
//
// Lookup rules:
//   1. Exact Hanzi / traditional form
//   2. Exact accented Vietnamese key
//   3. Exact no-tone Vietnamese alias
//
// No-tone keys are aliases only. They must never silently resolve a collision.

import {
  normalizeChineseText,
  normalizePandaAccentedText,
  normalizePandaNoToneText,
} from './panda-data-normalizer.js'

function unique(values = []) {
  return [...new Set(values.filter(Boolean))]
}

function normalizePinyinKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/ü/giu, 'v')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildVocabularyLookupKeys(entry = {}) {
  const viAccentedKeys = unique([
    entry.meaningVi,
    ...(entry.aliasesVi || []),
    ...(entry.keywordsVi || []),
  ].map(normalizePandaAccentedText))

  const viNoToneKeys = unique([
    ...(entry.aliasesNoTone || []),
    ...viAccentedKeys.map((value) => normalizePandaNoToneText(value)),
  ].map((value) => normalizePandaNoToneText(value)))

  const zhKeys = unique([
    entry.hanzi,
    entry.traditional,
  ].map(normalizeChineseText))

  const pinyinKeys = unique([
    entry.pinyin,
  ].map(normalizePinyinKey))

  return {
    viAccentedKeys,
    viNoToneKeys,
    zhKeys,
    pinyinKeys,
    lookupKeys: unique([
      ...zhKeys.map((value) => `zh:${value}`),
      ...viAccentedKeys.map((value) => `vi:${value}`),
      ...viNoToneKeys.map((value) => `vi_nt:${value}`),
      ...pinyinKeys.map((value) => `py:${value}`),
    ]),
  }
}

function buildEntry(entry) {
  const lookup = buildVocabularyLookupKeys(entry)

  return Object.freeze({
    ...entry,
    aliasesVi: lookup.viAccentedKeys,
    aliasesNoTone: lookup.viNoToneKeys,
    keywordsVi: lookup.viAccentedKeys,
    viAccentedKeys: lookup.viAccentedKeys,
    viNoToneKeys: lookup.viNoToneKeys,
    viKeys: lookup.viNoToneKeys,
    zhKeys: lookup.zhKeys,
    pinyinKeys: lookup.pinyinKeys,
    lookupKeys: lookup.lookupKeys,
    normalizationVersion: 2,
    tags: entry.tags || ['beginner'],
    source: entry.source || 'manual_curated',
  })
}

const CURATED_VOCABULARY = Object.freeze([
  buildEntry({
    id: 'curated-dau-hu',
    hanzi: '豆腐',
    traditional: '豆腐',
    pinyin: 'dòufu',
    meaningVi: 'đậu hũ',
    meaningEn: 'tofu',
    aliasesVi: ['đậu hũ', 'tàu hũ', 'đậu phụ'],
    aliasesNoTone: ['dau hu', 'tau hu', 'dau phu'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Từ chỉ đậu phụ hoặc tàu hũ.'],
  }),
  buildEntry({
    id: 'curated-dau-hu-chien',
    hanzi: '炸豆腐',
    traditional: '炸豆腐',
    pinyin: 'zhá dòufu',
    meaningVi: 'đậu hũ chiên',
    meaningEn: 'fried tofu',
    wordType: 'noun',
    aliasesVi: ['đậu hũ chiên', 'đậu phụ chiên', 'đậu phụ rán'],
    aliasesNoTone: ['dau hu chien', 'dau phu chien', 'dau phu ran'],
    examples: [
      {
        hanzi: '我喜欢吃炸豆腐。',
        pinyin: 'Wǒ xǐhuān chī zhá dòufu.',
        meaningVi: 'Tôi thích ăn đậu hũ chiên.',
      },
    ],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Đậu hũ chiên hoặc đậu phụ rán.'],
  }),
  buildEntry({
    id: 'curated-an-dau-hu-chien',
    hanzi: '吃炸豆腐',
    traditional: '吃炸豆腐',
    pinyin: 'chī zhá dòufu',
    meaningVi: 'ăn đậu hũ chiên',
    meaningEn: 'eat fried tofu',
    aliasesVi: ['ăn đậu hũ chiên', 'ăn đậu phụ chiên'],
    aliasesNoTone: ['an dau hu chien', 'an dau phu chien'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Cụm động từ: ăn đậu hũ chiên.'],
  }),
  buildEntry({
    id: 'curated-toi-thich-an-dau-hu-chien',
    hanzi: '我喜欢吃炸豆腐。',
    traditional: '我喜歡吃炸豆腐。',
    pinyin: 'Wǒ xǐhuān chī zhá dòufu.',
    meaningVi: 'Tôi thích ăn đậu hũ chiên.',
    meaningEn: 'I like to eat fried tofu.',
    aliasesVi: ['tôi thích ăn đậu hũ chiên'],
    aliasesNoTone: ['toi thich an dau hu chien'],
    examples: [],
    tags: ['food', 'beginner', 'sentence'],
    topicIds: ['food'],
    notesVi: ['Câu hoàn chỉnh: Tôi thích ăn đậu hũ chiên.'],
  }),
  buildEntry({
    id: 'curated-tieng-trung',
    hanzi: '汉语',
    traditional: '漢語',
    pinyin: 'Hànyǔ',
    meaningVi: 'tiếng Trung',
    meaningEn: 'Chinese language',
    aliasesVi: ['tiếng Trung', 'Hán ngữ'],
    aliasesNoTone: ['tieng trung', 'han ngu'],
    examples: [],
    tags: ['language', 'beginner'],
    topicIds: ['school'],
    notesVi: ['Tiếng Trung hoặc Hán ngữ.'],
  }),
  buildEntry({
    id: 'curated-ni-hao',
    hanzi: '你好',
    traditional: '你好',
    pinyin: 'nǐ hǎo',
    meaningVi: 'xin chào',
    meaningEn: 'hello',
    aliasesVi: ['xin chào', 'chào'],
    aliasesNoTone: ['xin chao', 'chao'],
    examples: [],
    tags: ['greeting', 'beginner'],
    topicIds: ['greeting'],
    notesVi: ['Cách chào hỏi cơ bản.'],
  }),
  buildEntry({
    id: 'curated-hoc-sinh',
    hanzi: '学生',
    traditional: '學生',
    pinyin: 'xuésheng',
    meaningVi: 'học sinh',
    meaningEn: 'student',
    aliasesVi: ['học sinh', 'sinh viên'],
    aliasesNoTone: ['hoc sinh', 'sinh vien'],
    examples: [],
    tags: ['school', 'beginner'],
    topicIds: ['school'],
    notesVi: ['Học sinh hoặc sinh viên tùy ngữ cảnh.'],
  }),
  buildEntry({
    id: 'curated-truong-hoc',
    hanzi: '学校',
    traditional: '學校',
    pinyin: 'xuéxiào',
    meaningVi: 'trường học',
    meaningEn: 'school',
    aliasesVi: ['trường học', 'trường'],
    aliasesNoTone: ['truong hoc', 'truong'],
    examples: [],
    tags: ['school', 'beginner'],
    topicIds: ['school'],
    notesVi: ['Trường học.'],
  }),
  buildEntry({
    id: 'curated-jintian',
    hanzi: '今天',
    traditional: '今天',
    pinyin: 'jīntiān',
    meaningVi: 'hôm nay',
    meaningEn: 'today',
    aliasesVi: ['hôm nay', 'ngày hôm nay'],
    aliasesNoTone: ['hom nay', 'ngay hom nay'],
    examples: [],
    tags: ['time', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Từ chỉ thời gian: hôm nay.'],
  }),
  buildEntry({
    id: 'curated-qiantian',
    hanzi: '前天',
    traditional: '前天',
    pinyin: 'qiántiān',
    meaningVi: 'hôm kia',
    meaningEn: 'the day before yesterday',
    wordType: 'adverb',
    aliasesVi: ['hôm kia'],
    aliasesNoTone: ['hom kia'],
    examples: [
      {
        hanzi: '我前天去了学校。',
        pinyin: 'Wǒ qiántiān qù le xuéxiào.',
        meaningVi: 'Hôm kia tôi đã đến trường.',
      },
    ],
    tags: ['time', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Từ chỉ thời gian: hôm kia.'],
  }),
  buildEntry({
    id: 'curated-xiayu',
    hanzi: '下雨',
    traditional: '下雨',
    pinyin: 'xiàyǔ',
    meaningVi: 'trời mưa',
    meaningEn: 'to rain',
    wordType: 'verb',
    aliasesVi: ['trời mưa', 'có mưa'],
    aliasesNoTone: ['troi mua', 'co mua'],
    examples: [
      {
        hanzi: '今天下雨了。',
        pinyin: 'Jīntiān xiàyǔ le.',
        meaningVi: 'Hôm nay trời mưa.',
      },
    ],
    tags: ['weather', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Động từ diễn tả trời mưa; không dùng alias đơn “mưa”.'],
  }),
  buildEntry({
    id: 'curated-haimei',
    hanzi: '还没',
    traditional: '還沒',
    pinyin: 'hái méi',
    meaningVi: 'vẫn chưa',
    meaningEn: 'not yet',
    aliasesVi: ['vẫn chưa', 'chưa'],
    aliasesNoTone: ['van chua', 'chua'],
    examples: [],
    tags: ['daily_life', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Dùng để nói một việc vẫn chưa xảy ra.'],
  }),
  buildEntry({
    id: 'curated-dua-hau',
    hanzi: '西瓜',
    traditional: '西瓜',
    pinyin: 'xīguā',
    meaningVi: 'dưa hấu',
    meaningEn: 'watermelon',
    aliasesVi: ['dưa hấu'],
    aliasesNoTone: ['dua hau'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Từ vựng trái cây cơ bản.'],
  }),
  buildEntry({
    id: 'curated-dau-den',
    hanzi: '黑豆',
    traditional: '黑豆',
    pinyin: 'hēidòu',
    meaningVi: 'đậu đen',
    meaningEn: 'black bean',
    aliasesVi: ['đậu đen'],
    aliasesNoTone: ['dau den'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Từ vựng đồ ăn cơ bản.'],
  }),
  buildEntry({
    id: 'curated-sua-dau-nanh',
    hanzi: '豆浆',
    traditional: '豆漿',
    pinyin: 'dòujiāng',
    meaningVi: 'sữa đậu nành',
    meaningEn: 'soy milk',
    aliasesVi: ['sữa đậu nành'],
    aliasesNoTone: ['sua dau nanh'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Đồ uống làm từ đậu nành.'],
  }),
  buildEntry({
    id: 'curated-dau-tay-strawberry',
    hanzi: '草莓',
    traditional: '草莓',
    pinyin: 'cǎoméi',
    meaningVi: 'dâu tây',
    meaningEn: 'strawberry',
    wordType: 'noun',
    aliasesVi: ['dâu tây', 'quả dâu tây'],
    aliasesNoTone: ['dau tay', 'qua dau tay'],
    examples: [
      {
        hanzi: '我喜欢吃草莓。',
        pinyin: 'Wǒ xǐhuān chī cǎoméi.',
        meaningVi: 'Tôi thích ăn dâu tây.',
      },
    ],
    tags: ['food', 'fruit', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Dâu tây là một loại trái cây.'],
  }),
  buildEntry({
    id: 'curated-dau-tay-pain',
    hanzi: '手疼',
    traditional: '手疼',
    pinyin: 'shǒu téng',
    meaningVi: 'đau tay',
    meaningEn: 'hand hurts',
    aliasesVi: ['đau tay', 'bị đau tay'],
    aliasesNoTone: ['dau tay', 'bi dau tay'],
    examples: [
      {
        hanzi: '我的手疼。',
        pinyin: 'Wǒ de shǒu téng.',
        meaningVi: 'Tay của tôi bị đau.',
      },
    ],
    tags: ['body', 'health', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Cụm từ diễn tả tay bị đau.'],
  }),
  buildEntry({
    id: 'curated-tay',
    hanzi: '手',
    traditional: '手',
    pinyin: 'shǒu',
    meaningVi: 'tay',
    meaningEn: 'hand',
    wordType: 'noun',
    aliasesVi: ['tay', 'bàn tay'],
    aliasesNoTone: ['tay', 'ban tay'],
    examples: [
      {
        hanzi: '这是我的手。',
        pinyin: 'Zhè shì wǒ de shǒu.',
        meaningVi: 'Đây là tay của tôi.',
      },
    ],
    tags: ['body', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Từ chỉ bàn tay.'],
  }),
])

function addToIndex(map, key, entry) {
  if (!key) return
  const current = map.get(key) || []
  if (!current.some((item) => item.id === entry.id)) current.push(entry)
  map.set(key, current)
}

function buildIndexes() {
  const byAccentedVietnamese = new Map()
  const byNoToneVietnamese = new Map()
  const byHanzi = new Map()
  const byPinyin = new Map()

  for (const entry of CURATED_VOCABULARY) {
    for (const key of entry.viAccentedKeys || []) addToIndex(byAccentedVietnamese, key, entry)
    for (const key of entry.viNoToneKeys || []) addToIndex(byNoToneVietnamese, key, entry)
    for (const key of entry.zhKeys || []) addToIndex(byHanzi, key, entry)
    for (const key of entry.pinyinKeys || []) addToIndex(byPinyin, key, entry)
  }

  return Object.freeze({
    byAccentedVietnamese,
    byNoToneVietnamese,
    byHanzi,
    byPinyin,
  })
}

const CURATED_INDEX = buildIndexes()

export function getCuratedVocabulary() {
  return CURATED_VOCABULARY
}

export function findCuratedVocabularyByAccentedVietnamese(keyword = '') {
  const key = normalizePandaAccentedText(keyword)
  return key ? [...(CURATED_INDEX.byAccentedVietnamese.get(key) || [])] : []
}

export function findCuratedVocabularyByNoToneVietnamese(keyword = '') {
  const key = normalizePandaNoToneText(keyword)
  return key ? [...(CURATED_INDEX.byNoToneVietnamese.get(key) || [])] : []
}

// Compatibility helper. Exact accented results win; otherwise return every
// no-tone candidate so the caller can detect ambiguity.
export function findCuratedVocabularyByVietnamese(keyword = '') {
  const accented = findCuratedVocabularyByAccentedVietnamese(keyword)
  if (accented.length) return accented
  return findCuratedVocabularyByNoToneVietnamese(keyword)
}

export function findCuratedVocabularyByHanzi(hanzi = '') {
  const key = normalizeChineseText(hanzi)
  return key ? (CURATED_INDEX.byHanzi.get(key)?.[0] || null) : null
}

export function findCuratedVocabularyByPinyin(pinyin = '') {
  const key = normalizePinyinKey(pinyin)
  return key ? [...(CURATED_INDEX.byPinyin.get(key) || [])] : []
}
