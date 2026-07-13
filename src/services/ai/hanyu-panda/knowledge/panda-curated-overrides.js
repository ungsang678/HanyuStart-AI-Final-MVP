// Runtime curated vocabulary overlay for the Hanyu Panda internal engine.
// This file is NOT auto-generated and may be edited freely.
//
// Purpose: provide a small, safe, curated vocabulary layer that fixes
// specific review-test gaps (food terms, "tiếng Trung", "ä½ å¥½") without
// touching the generated dataset files.
//
// Lookup priority (see findUnifiedVocabularyBy* helpers):
//   1. curated override exact match (normalized Vietnamese / Hanzi)
//   2. curated override no-tone alias (already included in aliasesNoTone)
//   3. generated manual Vietnamese data
//   4. generated Chinese/Hanzi data
//   5. safe fallback (handled by callers)

import { normalizePandaText } from './panda-data-normalizer.js'

function buildEntry(entry) {
  const aliasesVi = Array.from(new Set([...(entry.aliasesVi || []), ...(entry.keywordsVi || []), entry.meaningVi].filter(Boolean)))
  const aliasesNoTone = Array.from(new Set([
    ...(entry.aliasesNoTone || []),
    ...aliasesVi.map((alias) => normalizePandaText(alias)),
  ].filter(Boolean)))
  return Object.freeze({
    ...entry,
    aliasesVi,
    aliasesNoTone,
    keywordsVi: aliasesVi,
    viKeys: aliasesNoTone,
    zhKeys: [entry.hanzi, entry.traditional].filter(Boolean),
    tags: entry.tags || ['beginner'],
    source: entry.source || 'manual_curated',
  })
}

const CURATED_VOCABULARY = Object.freeze([
  buildEntry({
    id: 'curated-dau-hu',
    hanzi: 'è±†è…',
    traditional: 'è±†è…',
    pinyin: 'dòufu',
    meaningVi: 'đậu hũ',
    meaningEn: 'tofu',
    aliasesVi: ['đậu hũ', 'tàu hũ', 'đậu phụ', 'dau hu', 'tau hu'],
    aliasesNoTone: ['dau hu', 'tau hu'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Từ chỉ đậu phụ / tàu hũ.'],
  }),
  buildEntry({
    id: 'curated-dau-hu-chien',
    hanzi: 'ç‚¸è±†è…',
    traditional: 'ç‚¸è±†è…',
    pinyin: 'zhá dòufu',
    meaningVi: 'đậu hũ chiên',
    meaningEn: 'fried tofu',
    aliasesVi: ['đậu hũ chiên', 'dau hu chien'],
    aliasesNoTone: ['dau hu chien'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Đậu hũ chiên / đậu phụ rán.'],
  }),
  buildEntry({
    id: 'curated-an-dau-hu-chien',
    hanzi: 'åƒç‚¸è±†è…',
    traditional: 'åƒç‚¸è±†è…',
    pinyin: 'chī zhá dòufu',
    meaningVi: 'ăn đậu hũ chiên',
    meaningEn: 'eat fried tofu',
    aliasesVi: ['ăn đậu hũ chiên', 'an dau hu chien'],
    aliasesNoTone: ['an dau hu chien'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food'],
    notesVi: ['Cụm từ: ăn đậu hũ chiên.'],
  }),
  buildEntry({
    id: 'curated-toi-thich-an-dau-hu-chien',
    hanzi: 'æˆ‘å–œæ¬¢åƒç‚¸è±†è…ã€‚',
    traditional: 'æˆ‘å–œæ­¡åƒç‚¸è±†è…ã€‚',
    pinyin: 'Wǒ xǐhuān chī zhá dòufu.',
    meaningVi: 'Tôi thích ăn đậu hũ chiên.',
    meaningEn: 'I like to eat fried tofu.',
    aliasesVi: ['tôi thích ăn đậu hũ chiên', 'toi thich an dau hu chien'],
    aliasesNoTone: ['toi thich an dau hu chien'],
    examples: [],
    tags: ['food', 'beginner', 'sentence'],
    topicIds: ['food'],
    notesVi: ['Câu hoàn chỉnh: tôi thích ăn đậu hũ chiên.'],
  }),
  buildEntry({
    id: 'curated-tieng-trung',
    hanzi: 'æ±‰è¯­',
    traditional: 'æ¼¢èªž',
    pinyin: 'Hànyǔ',
    meaningVi: 'tiếng Trung / Hán ngữ',
    meaningEn: 'Chinese language',
    aliasesVi: ['tiếng Trung', 'tieng trung', 'Hán ngữ'],
    aliasesNoTone: ['tieng trung', 'han ngu'],
    examples: [],
    tags: ['language', 'beginner'],
    topicIds: ['school'],
    notesVi: ['Tiếng Trung (Hán ngữ).'],
  }),
  buildEntry({
    id: 'curated-ni-hao',
    hanzi: 'ä½ å¥½',
    traditional: 'ä½ å¥½',
    pinyin: 'nÇ hÇŽo',
    meaningVi: 'xin chào',
    meaningEn: 'hello',
    aliasesVi: ['xin chào', 'xin chao', 'chào'],
    aliasesNoTone: ['xin chao', 'chao'],
    examples: [],
    tags: ['greeting', 'beginner'],
    topicIds: ['greeting'],
    notesVi: ['Chào hỏi cơ bản.'],
  }),
  buildEntry({
    id: 'curated-hoc-sinh',
    hanzi: 'å­¦ç”Ÿ',
    traditional: 'å­¸ç”Ÿ',
    pinyin: 'xuésheng',
    meaningVi: 'học sinh',
    meaningEn: 'student',
    aliasesVi: ['học sinh', 'hoc sinh', 'sinh viên'],
    aliasesNoTone: ['hoc sinh', 'sinh vien'],
    examples: [],
    tags: ['school', 'beginner'],
    topicIds: ['school'],
    notesVi: ['Học sinh / sinh viên.'],
  }),
  buildEntry({
    id: 'curated-truong-hoc',
    hanzi: 'å­¦æ ¡',
    traditional: 'å­¸æ ¡',
    pinyin: 'xuéxiào',
    meaningVi: 'trường học',
    meaningEn: 'school',
    aliasesVi: ['trường học', 'truong hoc', 'trường'],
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
    aliasesVi: ['hôm nay', 'hom nay', 'ngày hôm nay'],
    aliasesNoTone: ['hom nay', 'ngay hom nay'],
    examples: [],
    tags: ['time', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Từ chỉ thời gian: hôm nay.'],
  }),
  buildEntry({
    id: 'curated-haimei',
    hanzi: '还没',
    traditional: '還沒',
    pinyin: 'hái méi',
    meaningVi: 'vẫn chưa / chưa',
    meaningEn: 'not yet',
    aliasesVi: ['vẫn chưa', 'chưa', 'van chua', 'chua'],
    aliasesNoTone: ['van chua', 'chua'],
    examples: [],
    tags: ['daily_life', 'beginner'],
    topicIds: ['daily_life'],
    notesVi: ['Dùng để nói việc gì đó vẫn chưa xảy ra.'],
  }),
  buildEntry({
    id: 'curated-dua-hau',
    hanzi: '西瓜',
    traditional: '西瓜',
    pinyin: 'xīguā',
    meaningVi: 'dưa hấu',
    meaningEn: 'watermelon',
    aliasesVi: ['dưa hấu', 'dua hau'],
    aliasesNoTone: ['dua hau'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Từ vựng đồ ăn / trái cây beginner.'],
  }),
  buildEntry({
    id: 'curated-dau-den',
    hanzi: '黑豆',
    traditional: '黑豆',
    pinyin: 'hēidòu',
    meaningVi: 'đậu đen',
    meaningEn: 'black bean',
    aliasesVi: ['đậu đen', 'dau den'],
    aliasesNoTone: ['dau den'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Từ vựng đồ ăn beginner.'],
  }),
  buildEntry({
    id: 'curated-sua-dau-nanh',
    hanzi: '豆浆',
    traditional: '豆漿',
    pinyin: 'dòujiāng',
    meaningVi: 'sữa đậu nành',
    meaningEn: 'soy milk',
    aliasesVi: ['sữa đậu nành', 'sua dau nanh'],
    aliasesNoTone: ['sua dau nanh'],
    examples: [],
    tags: ['food', 'beginner'],
    topicIds: ['food_drinks'],
    notesVi: ['Đồ uống làm từ đậu nành.'],
  }),])

export function getCuratedVocabulary() {
  return CURATED_VOCABULARY
}

export function findCuratedVocabularyByVietnamese(keyword = '') {
  const normalized = normalizePandaText(keyword)
  if (!normalized) return []
  return CURATED_VOCABULARY.filter((entry) => {
    const candidates = [
      entry.meaningVi,
      ...(entry.keywordsVi || []),
      ...(entry.aliasesVi || []),
      ...(entry.aliasesNoTone || []),
    ]
    return candidates.some((candidate) => normalizePandaText(candidate) === normalized)
  })
}

export function findCuratedVocabularyByHanzi(hanzi = '') {
  const normalized = String(hanzi || '').replace(/[\sï¼Œã€‚ï¼ï¼Ÿã€ï¼›ï¼š,.!?;:()[\]{}"'“”‘’]/g, '').trim()
  if (!normalized) return null
  return CURATED_VOCABULARY.find((entry) => (entry.zhKeys || []).includes(normalized)) || null
}
