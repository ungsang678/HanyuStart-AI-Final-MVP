// Curated Vietnamese grammar explanations for the Hanyu Panda internal engine.
// All explanations are written in beginner-friendly Vietnamese.
// No external grammar text is copied verbatim.

const CURATED_GRAMMAR = Object.freeze([
  {
    id: 'curated-grammar-wo-jiao-name',
    titleVi: 'Giới thiệu tên với 我叫',
    titleZh: '我叫 + tên',
    level: 'beginner',
    structure: '我叫 + tên',
    pattern: '我叫 + tên',
    meaningVi: 'Tôi tên là…',
    explanationVi: 'Dùng 我叫 (wǒ jiào) + tên của bạn để giới thiệu bản thân với người khác. Đây là mẫu câu cơ bản nhất trong giao tiếp khi gặp lần đầu.',
    usageNotesVi: [
      'Chỉ dùng cho tên người, không dùng cho tên đồ vật.',
      'Không cần thêm trợ từ hay động từ khác.',
    ],
    keywords: ['æˆ‘å«', 'wo jiao', 'tên là', 'giới thiệu tên', 'tôi tên là'],
    examples: [
      {
        hanzi: 'æˆ‘å«å®‰ã€‚',
        pinyin: 'Wǒ jiào Ān.',
        meaningVi: 'Tôi tên là An.',
      },
      {
        hanzi: 'æˆ‘å«å°æ˜Žã€‚',
        pinyin: 'Wǒ jiào Xiǎo Míng.',
        meaningVi: 'Tôi tên là Tiểu Minh.',
      },
      {
        hanzi: 'å¥¹å«å°çº¢ã€‚',
        pinyin: 'Tā jiào Xiǎo Hóng.',
        meaningVi: 'Cô ấy tên là Tiểu Hồng.',
      },
    ],
    commonMistakesVi: [
      'Không nói "Wǒ shì jiào…" (thừa 是).',
      'Không nói "Wǒ de míngzì jiào…" trong giao tiếp thường ngày (dài dòng).',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-a-shi-b',
    titleVi: 'Câu khẳng định với 是',
    titleZh: 'A æ˜¯ B',
    level: 'beginner',
    structure: 'Chủ ngữ + 是 + Danh từ',
    pattern: 'A æ˜¯ B',
    meaningVi: 'A là B',
    explanationVi: '是 (shì) là động từ "là" trong tiếng Trung. Dùng để nối chủ ngữ với danh từ nhằm giới thiệu, nhận diện hoặc khẳng định một người/vật là ai/cái gì.',
    usageNotesVi: [
      '是 chỉ dùng với danh từ, không dùng với tính từ (tính từ đứng ngay sau chủ ngữ).',
      'Câu phủ định: thay 是 bằng 不是 (bù shì).',
    ],
    keywords: ['æ˜¯', 'shi', 'là', 'A æ˜¯ B', 'a shi b'],
    examples: [
      {
        hanzi: 'æˆ‘æ˜¯å­¦ç”Ÿã€‚',
        pinyin: 'Wǒ shì xué sheng.',
        meaningVi: 'Tôi là học sinh.',
      },
      {
        hanzi: 'ä»–æ˜¯è€å¸ˆã€‚',
        pinyin: 'Tā shì lǎo shī.',
        meaningVi: 'Anh ấy là giáo viên.',
      },
      {
        hanzi: 'è¿™ä¸æ˜¯æˆ‘çš„ä¹¦ã€‚',
        pinyin: 'Zhè bù shì wǒ de shū.',
        meaningVi: 'Đây không phải sách của tôi.',
      },
    ],
    commonMistakesVi: [
      'Không dùng 是 trước tính từ: "Tā shì piàoliang" → sai. Đúng: "Tā hěn piàoliang".',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-ma-question',
    titleVi: 'Câu hỏi có/không với 吗',
    titleZh: 'Câu khẳng định + 吗？',
    level: 'beginner',
    structure: 'Câu khẳng định + 吗？',
    pattern: 'Câu khẳng định + 吗？',
    meaningVi: '… phải không / có … không?',
    explanationVi: 'Thêm 吗 (ma) vào cuối câu khẳng định để biến nó thành câu hỏi yes/no. Đây là cách đặt câu hỏi đơn giản nhất trong tiếng Trung.',
    usageNotesVi: [
      'Không thay đổi trật tự từ trong câu.',
      '吗 là trợ từ nghi vấn, luôn đặt cuối câu.',
    ],
    keywords: ['å—', 'ma', 'ma?', 'câu hỏi', 'cau hoi', 'có không', 'co khong', 'phải không', 'yes no'],
    examples: [
      {
        hanzi: 'ä½ å¥½å—ï¼Ÿ',
        pinyin: 'NÇ hÇŽo ma?',
        meaningVi: 'Bạn khỏe không?',
      },
      {
        hanzi: 'ä½ æ˜¯å­¦ç”Ÿå—ï¼Ÿ',
        pinyin: 'Nǐ shì xué sheng ma?',
        meaningVi: 'Bạn là học sinh phải không?',
      },
      {
        hanzi: 'ä½ å–œæ¬¢æ±‰è¯­å—ï¼Ÿ',
        pinyin: 'Nǐ xǐ huān Hàn yǔ ma?',
        meaningVi: 'Bạn thích tiếng Trung phải không?',
      },
    ],
    commonMistakesVi: [
      'Không dùng 吗 với từ để hỏi khác (什么, 谁, 哪里…).',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-xihuan-object',
    titleVi: 'Nói sở thích với 喜欢',
    titleZh: 'Chủ ngữ + 喜欢 + tân ngữ',
    level: 'beginner',
    structure: 'Chủ ngữ + 喜欢 + Tân ngữ',
    pattern: 'Chủ ngữ + 喜欢 + tân ngữ',
    meaningVi: 'Ai đó thích cái gì / ai đó',
    explanationVi: '喜欢 (xǐhuān) là động từ "thích". Dùng để diễn đạt sở thích hoặc cảm xúc tích cực với một người, sự vật hoặc hoạt động.',
    usageNotesVi: [
      'Có thể đứng trước danh từ hoặc động từ.',
      'Thích làm gì: 喜欢 + động từ. Ví dụ: 我喜欢学习 (Wǒ xǐhuān xuéxí) — Tôi thích học.',
    ],
    keywords: ['å–œæ¬¢', 'xihuan', 'thích', 'sở thích', 'so thich'],
    examples: [
      {
        hanzi: 'æˆ‘å–œæ¬¢æ±‰è¯­ã€‚',
        pinyin: 'Wǒ xǐ huān Hàn yǔ.',
        meaningVi: 'Tôi thích tiếng Trung.',
      },
      {
        hanzi: 'æˆ‘å–œæ¬¢åƒè‹¹æžœã€‚',
        pinyin: 'Wǒ xǐ huān chī píng guǒ.',
        meaningVi: 'Tôi thích ăn táo.',
      },
      {
        hanzi: 'ä»–ä¸å–œæ¬¢å–èŒ¶ã€‚',
        pinyin: 'Tā bù xǐ huān hē chá.',
        meaningVi: 'Anh ấy không thích uống trà.',
      },
    ],
    commonMistakesVi: [
      'Phủ định: 不 đứng trước 喜欢: 不喜欢 (bù xǐhuān).',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-zai-place',
    titleVi: 'Nói vị trí với 在',
    titleZh: 'Chủ ngữ + 在 + địa điểm',
    level: 'beginner',
    structure: 'Chủ ngữ + 在 + Địa điểm',
    pattern: 'Chủ ngữ + 在 + địa điểm',
    meaningVi: 'Ai đó ở đâu',
    explanationVi: '在 (zài) là động từ chỉ vị trí, nơi chốn. Dùng để nói ai đó hoặc cái gì đó đang ở đâu.',
    usageNotesVi: [
      '在 + địa điểm: diễn tả sự tồn tại tại một nơi.',
      'Có thể dùng với động từ khác để chỉ hành động đang xảy ra: 在 + động từ (正在).',
    ],
    keywords: ['åœ¨', 'zai', 'ở', 'ở đâu', 'o dau', 'địa điểm', 'dia diem', 'vị trí'],
    examples: [
      {
        hanzi: 'æˆ‘åœ¨å­¦æ ¡ã€‚',
        pinyin: 'Wǒ zài xué xiào.',
        meaningVi: 'Tôi ở trường học.',
      },
      {
        hanzi: 'è€å¸ˆåœ¨å­¦æ ¡ã€‚',
        pinyin: 'Lǎo shī zài xué xiào.',
        meaningVi: 'Giáo viên ở trường học.',
      },
    ],
    commonMistakesVi: [
      'Không dùng 是 để nói vị trí: "Wǒ shì xuéxiào" → sai. Đúng: "Wǒ zài xuéxiào".',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-you-possession',
    titleVi: 'Diễn đạt sở hữu với 有',
    titleZh: 'Chủ ngữ + 有 + tân ngữ',
    level: 'beginner',
    structure: 'Chủ ngữ + 有 + Tân ngữ',
    pattern: 'Chủ ngữ + 有 + tân ngữ',
    meaningVi: 'Ai đó có cái gì / có ai đó',
    explanationVi: '有 (yǒu) là động từ "có". Dùng để nói về sự sở hữu hoặc sự tồn tại của người/vật.',
    usageNotesVi: [
      'Phủ định: dùng 没有 (méiyǒu), không dùng 不有.',
      '有 không dùng với 是.',
    ],
    keywords: ['æœ‰', 'you', 'có', 'co', 'sở hữu', 'so huu', 'có cái gì'],
    examples: [
      {
        hanzi: 'æˆ‘æœ‰å“¥å“¥ã€‚',
        pinyin: 'Wǒ yǒu gē ge.',
        meaningVi: 'Tôi có anh trai.',
      },
      {
        hanzi: 'å¥¹æ²¡æœ‰ä¹¦ã€‚',
        pinyin: 'Tā méi yǒu shū.',
        meaningVi: 'Cô ấy không có sách.',
      },
      {
        hanzi: 'ä½ æœ‰é’±å—ï¼Ÿ',
        pinyin: 'Nǐ yǒu qián ma?',
        meaningVi: 'Bạn có tiền không?',
      },
    ],
    commonMistakesVi: [
      'Không nói "Wǒ bù yǒu" (sai). Đúng: "Wǒ méiyǒu".',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-de-possession',
    titleVi: 'Nói sở hữu với 的',
    titleZh: 'A çš„ B',
    level: 'beginner',
    structure: 'Người sở hữu + 的 + Vật/Người được sở hữu',
    pattern: 'A çš„ B',
    meaningVi: 'B của A',
    explanationVi: '的 (de) là trợ từ sở hữu, dùng để nối người sở hữu với sự vật hoặc người có liên quan. Giống như dấu "sở hữu" (’s) trong tiếng Anh hoặc từ "của" trong tiếng Việt.',
    usageNotesVi: [
      '的 có thể lược bỏ khi quan hệ sở hữu hiển nhiên (gia đình, người thân).',
      'Luôn giữ 的 khi sở hữu đồ vật cụ thể.',
    ],
    keywords: ['çš„', 'de', 'của', 'cua', 'sở hữu', 'so huu', 'possession'],
    examples: [
      {
        hanzi: 'æˆ‘çš„ä¹¦ã€‚',
        pinyin: 'WÇ’ de shÅ«.',
        meaningVi: 'Sách của tôi.',
      },
      {
        hanzi: 'ä½ çš„åå­—ã€‚',
        pinyin: 'Nǐ de míng zì.',
        meaningVi: 'Tên của bạn.',
      },
      {
        hanzi: 'è¿™æ˜¯æˆ‘å¦ˆå¦ˆçš„æ‰‹æœºã€‚',
        pinyin: 'Zhè shì wǒ mā ma de shǒu jī.',
        meaningVi: 'Đây là điện thoại của mẹ tôi.',
      },
    ],
    commonMistakesVi: [
      'Không dùng 的 sau đại từ nhân xưng khi nói về người thân: "Wǒ de māma" → có thể nói "Wǒ māma".',
    ],
    source: 'manual_curated',
  },
  {
    id: 'curated-grammar-wo-xiang-verb',
    titleVi: 'Nói mong muốn với 我想',
    titleZh: '我想 + động từ',
    level: 'beginner',
    structure: '我想 + động từ',
    pattern: '我想 + động từ',
    meaningVi: 'Tôi muốn làm gì đó',
    explanationVi: 'Dùng 我想 (wǒ xiǎng) trước động từ để nói điều mình muốn làm. Ví dụ: 我想喝水。= Tôi muốn uống nước.',
    usageNotesVi: [
      'Sau 我想 thường là một động từ hoặc cụm động từ.',
      'Không dùng mẫu này để nói sở thích chung; sở thích dùng 喜欢.',
    ],
    keywords: ['我想', 'wo xiang', '我想 + động từ', '我想 + dong tu', 'muốn làm gì', 'muon lam gi'],
    examples: [
      { hanzi: '我想喝水。', pinyin: 'Wǒ xiǎng hē shuǐ.', meaningVi: 'Tôi muốn uống nước.' },
      { hanzi: '我想学习汉语。', pinyin: 'Wǒ xiǎng xuéxí Hànyǔ.', meaningVi: 'Tôi muốn học tiếng Trung.' },
    ],
    commonMistakesVi: ['Không nhầm 我想 + động từ với 喜欢 + tân ngữ/động từ.'],
    source: 'manual_curated',
  },])

export function getCuratedGrammar() {
  return CURATED_GRAMMAR
}

export function findCuratedGrammarByText(text = '') {
  const normalized = String(text || '').toLowerCase().trim()
  if (!normalized) return null

  // Match by checking if any keyword is a word-like match in the query.
  const matches = CURATED_GRAMMAR.filter((pattern) =>
    (pattern.keywords || []).some((kw) => {
      const nkw = String(kw || '').toLowerCase().trim()
      return nkw && normalized.includes(nkw)
    }),
  )

  return matches[0] || null
}
