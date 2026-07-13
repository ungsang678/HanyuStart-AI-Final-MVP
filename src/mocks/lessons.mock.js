import { ASSETS } from '../constants/assets.js'

export const topics = [
  { id: 'greetings', label: 'Chào hỏi', icon: ASSETS.icons.learning.dialogue },
  { id: 'numbers', label: 'Số đếm', icon: ASSETS.icons.learning.pinyin },
  { id: 'family', label: 'Gia đình', icon: ASSETS.icons.learning.vocabulary },
  { id: 'food', label: 'Đồ ăn', icon: ASSETS.icons.learning.topic },
  { id: 'shopping', label: 'Mua sắm', icon: ASSETS.icons.practice.choice },
  { id: 'travel', label: 'Du lịch', icon: ASSETS.icons.learning.listening },
]

const coverSource = (alt, icon = ASSETS.illustrations.foundationBoard) => ({
  type: 'static',
  staticPath: icon,
  fallbackPath: ASSETS.placeholders.image,
  alt,
})

const basicVocabulary = [
  {
    hanzi: '你好',
    pinyin: 'nǐ hǎo',
    meaningVi: 'Xin chào',
    exampleHanzi: '你好，我叫小明。',
    examplePinyin: 'Nǐ hǎo, wǒ jiào Xiǎomíng.',
    exampleMeaningVi: 'Xin chào, tôi tên là Tiểu Minh.',
  },
  {
    hanzi: '谢谢',
    pinyin: 'xièxie',
    meaningVi: 'Cảm ơn',
    exampleHanzi: '谢谢你。',
    examplePinyin: 'Xièxie nǐ.',
    exampleMeaningVi: 'Cảm ơn bạn.',
  },
  {
    hanzi: '再见',
    pinyin: 'zàijiàn',
    meaningVi: 'Tạm biệt',
    exampleHanzi: '老师，再见。',
    examplePinyin: 'Lǎoshī, zàijiàn.',
    exampleMeaningVi: 'Thầy/cô ơi, tạm biệt.',
  },
]

const basicPatterns = [
  {
    patternHanzi: '我叫 + tên',
    patternPinyin: 'wǒ jiào + tên',
    meaningVi: 'Tôi tên là...',
    explanationVi: 'Dùng để giới thiệu tên trong tình huống chào hỏi cơ bản.',
    examples: [
      {
        hanzi: '我叫小明。',
        pinyin: 'Wǒ jiào Xiǎomíng.',
        meaningVi: 'Tôi tên là Tiểu Minh.',
      },
      {
        hanzi: '她叫小兰。',
        pinyin: 'Tā jiào Xiǎolán.',
        meaningVi: 'Cô ấy tên là Tiểu Lan.',
      },
    ],
  },
  {
    patternHanzi: '你好吗？',
    patternPinyin: 'nǐ hǎo ma?',
    meaningVi: 'Bạn khỏe không?',
    explanationVi: 'Mẫu câu hỏi thăm đơn giản, dùng sau lời chào.',
    examples: [
      {
        hanzi: '王老师，你好吗？',
        pinyin: 'Wáng lǎoshī, nǐ hǎo ma?',
        meaningVi: 'Thầy Vương, thầy khỏe không?',
      },
    ],
  },
]

const basicDialogues = [
  {
    speaker: 'Lan',
    lineHanzi: '你好！',
    linePinyin: 'Nǐ hǎo!',
    lineMeaningVi: 'Xin chào!',
    sortOrder: 1,
  },
  {
    speaker: 'Học viên Demo',
    lineHanzi: '你好，我叫小明。',
    linePinyin: 'Nǐ hǎo, wǒ jiào Xiǎomíng.',
    lineMeaningVi: 'Xin chào, tôi tên là Tiểu Minh.',
    sortOrder: 2,
  },
  {
    speaker: 'Lan',
    lineHanzi: '很高兴认识你。',
    linePinyin: 'Hěn gāoxìng rènshi nǐ.',
    lineMeaningVi: 'Rất vui được biết bạn.',
    sortOrder: 3,
  },
]

const compactLessonContent = (topicLabel) => ({
  vocabularies: [
    {
      hanzi: '学习',
      pinyin: 'xuéxí',
      meaningVi: `Học tập trong chủ đề ${topicLabel}`,
      exampleHanzi: '我学习中文。',
      examplePinyin: 'Wǒ xuéxí Zhōngwén.',
      exampleMeaningVi: 'Tôi học tiếng Trung.',
    },
    {
      hanzi: '很好',
      pinyin: 'hěn hǎo',
      meaningVi: 'Rất tốt',
      exampleHanzi: '今天很好。',
      examplePinyin: 'Jīntiān hěn hǎo.',
      exampleMeaningVi: 'Hôm nay rất tốt.',
    },
  ],
  sentencePatterns: [
    {
      patternHanzi: '这是 + danh từ',
      patternPinyin: 'zhè shì + danh từ',
      meaningVi: 'Đây là...',
      explanationVi: `Mẫu câu nhận diện nhanh đồ vật hoặc người trong chủ đề ${topicLabel}.`,
      examples: [
        {
          hanzi: '这是我的书。',
          pinyin: 'Zhè shì wǒ de shū.',
          meaningVi: 'Đây là sách của tôi.',
        },
      ],
    },
  ],
  dialogues: [
    {
      speaker: 'A',
      lineHanzi: '你想学习吗？',
      linePinyin: 'Nǐ xiǎng xuéxí ma?',
      lineMeaningVi: 'Bạn muốn học không?',
      sortOrder: 1,
    },
    {
      speaker: 'B',
      lineHanzi: '我想学习。',
      linePinyin: 'Wǒ xiǎng xuéxí.',
      lineMeaningVi: 'Tôi muốn học.',
      sortOrder: 2,
    },
  ],
})

export const lessons = [
  {
    id: 'lesson-greetings-basic',
    topicId: 'greetings',
    titleVi: 'Chào hỏi cơ bản',
    titleHanzi: '打招呼',
    pinyin: 'dǎ zhāohu',
    descriptionVi: 'Làm quen lời chào, hỏi thăm và giới thiệu tên trong tình huống đầu tiên.',
    level: 'HSK 1',
    durationMinutes: 12,
    progressPercent: 68,
    status: 'in_progress',
    coverImageSource: coverSource('Minh họa bài chào hỏi cơ bản', ASSETS.icons.learning.dialogue),
    vocabularies: basicVocabulary,
    sentencePatterns: basicPatterns,
    dialogues: basicDialogues,
  },
  {
    id: 'lesson-numbers-1-10',
    topicId: 'numbers',
    titleVi: 'Số đếm 1-10',
    titleHanzi: '数字一到十',
    pinyin: 'shùzì yī dào shí',
    descriptionVi: 'Nhận diện và đọc các số cơ bản từ một đến mười.',
    level: 'HSK 1',
    durationMinutes: 10,
    progressPercent: 100,
    status: 'completed',
    coverImageSource: coverSource('Minh họa bài số đếm', ASSETS.icons.learning.pinyin),
    ...compactLessonContent('Số đếm'),
  },
  {
    id: 'lesson-family-members',
    topicId: 'family',
    titleVi: 'Gia đình của tôi',
    titleHanzi: '我的家人',
    pinyin: 'wǒ de jiārén',
    descriptionVi: 'Gọi tên thành viên gia đình và giới thiệu gia đình ngắn gọn.',
    level: 'HSK 1',
    durationMinutes: 15,
    progressPercent: 35,
    status: 'in_progress',
    coverImageSource: coverSource('Minh họa bài gia đình', ASSETS.icons.learning.vocabulary),
    ...compactLessonContent('Gia đình'),
  },
  {
    id: 'lesson-food-ordering',
    topicId: 'food',
    titleVi: 'Gọi món đơn giản',
    titleHanzi: '点菜',
    pinyin: 'diǎn cài',
    descriptionVi: 'Học cách gọi đồ ăn, đồ uống và nói sở thích cơ bản.',
    level: 'HSK 1',
    durationMinutes: 14,
    progressPercent: 0,
    status: 'not_started',
    coverImageSource: coverSource('Minh họa bài gọi món', ASSETS.icons.learning.topic),
    ...compactLessonContent('Đồ ăn'),
  },
  {
    id: 'lesson-shopping-price',
    topicId: 'shopping',
    titleVi: 'Hỏi giá khi mua sắm',
    titleHanzi: '问价格',
    pinyin: 'wèn jiàgé',
    descriptionVi: 'Luyện hỏi giá, số lượng và câu trả lời ngắn khi mua sắm.',
    level: 'HSK 1',
    durationMinutes: 16,
    progressPercent: 0,
    status: 'not_started',
    coverImageSource: coverSource('Minh họa bài mua sắm', ASSETS.icons.practice.choice),
    ...compactLessonContent('Mua sắm'),
  },
  {
    id: 'lesson-travel-directions',
    topicId: 'travel',
    titleVi: 'Hỏi đường cơ bản',
    titleHanzi: '问路',
    pinyin: 'wèn lù',
    descriptionVi: 'Làm quen câu hỏi đường và các từ chỉ vị trí đơn giản.',
    level: 'HSK 1',
    durationMinutes: 18,
    progressPercent: 0,
    status: 'not_started',
    coverImageSource: coverSource('Minh họa bài du lịch', ASSETS.icons.learning.listening),
    ...compactLessonContent('Du lịch'),
  },
  {
    id: 'lesson-greetings-polite',
    topicId: 'greetings',
    titleVi: 'Chào hỏi lịch sự',
    titleHanzi: '礼貌问候',
    pinyin: 'lǐmào wènhòu',
    descriptionVi: 'Mở rộng lời chào khi gặp thầy cô, người lớn và bạn mới.',
    level: 'HSK 1',
    durationMinutes: 13,
    progressPercent: 12,
    status: 'in_progress',
    coverImageSource: coverSource('Minh họa chào hỏi lịch sự', ASSETS.icons.ai.createDialogue),
    ...compactLessonContent('Chào hỏi'),
  },
  {
    id: 'lesson-family-questions',
    topicId: 'family',
    titleVi: 'Hỏi về gia đình',
    titleHanzi: '问家人',
    pinyin: 'wèn jiārén',
    descriptionVi: 'Đặt câu hỏi đơn giản về thành viên và số người trong gia đình.',
    level: 'HSK 1',
    durationMinutes: 17,
    progressPercent: 0,
    status: 'not_started',
    coverImageSource: coverSource('Minh họa hỏi về gia đình', ASSETS.icons.learning.hanzi),
    ...compactLessonContent('Gia đình'),
  },
]

export const recommendedLessonIds = [
  'lesson-greetings-basic',
  'lesson-family-members',
  'lesson-greetings-polite',
]

export const continueLessonId = 'lesson-greetings-basic'

export function findLessonById(lessonId) {
  return lessons.find((lesson) => lesson.id === lessonId) || lessons[0]
}
