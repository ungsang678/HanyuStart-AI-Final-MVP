import { pathToFileURL } from 'node:url'

import { ASSETS } from '../src/constants/assets.js'
import { buildOfficialVocabularyLookupKeys } from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import { handleSeedScriptError, initializeFirebaseAdmin } from './firebase-admin-init.mjs'

const staticImage = (path, alt) => ({
  type: 'static',
  path,
  fallbackPath: ASSETS.placeholders.image,
  alt,
})

const noneImage = (alt) => ({
  type: 'none',
  fallbackPath: ASSETS.placeholders.image,
  alt,
})

const topics = [
  {
    id: 'topic-beginner-foundation',
    slug: 'beginner-foundation',
    titleVi: 'Nền tảng nhập môn',
    titleHanzi: '入门基础',
    pinyin: 'rùmén jīchǔ',
    descriptionVi: 'Các bài học đầu tiên để làm quen phát âm, chào hỏi và số đếm.',
    level: 'beginner',
    status: 'published',
    sortOrder: 1,
    iconSource: staticImage(ASSETS.icons.learning.pinyin, 'Biểu tượng nền tảng nhập môn'),
    lessonCount: 2,
  },
  {
    id: 'topic-everyday-basics',
    slug: 'everyday-basics',
    titleVi: 'Giao tiếp hằng ngày',
    titleHanzi: '日常交流',
    pinyin: 'rìcháng jiāoliú',
    descriptionVi: 'Từ vựng và mẫu câu thường gặp trong các tình huống đơn giản.',
    level: 'beginner',
    status: 'published',
    sortOrder: 2,
    iconSource: staticImage(ASSETS.icons.learning.dialogue, 'Biểu tượng giao tiếp hằng ngày'),
    lessonCount: 0,
  },
  {
    id: 'topic-family-introduction',
    slug: 'family-introduction',
    titleVi: 'Gia đình và giới thiệu',
    titleHanzi: '家庭介绍',
    pinyin: 'jiātíng jièshào',
    descriptionVi: 'Học cách gọi tên người thân và giới thiệu gia đình bằng câu ngắn.',
    level: 'beginner',
    status: 'published',
    sortOrder: 3,
    iconSource: staticImage(ASSETS.icons.learning.vocabulary, 'Biểu tượng gia đình và giới thiệu'),
    lessonCount: 1,
  },
]

const lessons = [
  {
    id: 'lesson-greetings-basic',
    topicId: 'topic-beginner-foundation',
    slug: 'greetings-basic',
    titleVi: 'Chào hỏi cơ bản',
    titleHanzi: '打招呼',
    pinyin: 'dǎ zhāohu',
    descriptionVi: 'Làm quen lời chào, hỏi thăm và giới thiệu tên trong tình huống đầu tiên.',
    summaryVi: 'Học cách chào hỏi, cảm ơn, xin lỗi và tạm biệt ở mức nhập môn.',
    level: 'beginner',
    status: 'published',
    sortOrder: 1,
    estimatedMinutes: 12,
    coverImageSource: staticImage(ASSETS.icons.learning.dialogue, 'Minh họa bài chào hỏi cơ bản'),
    tags: ['greetings', 'beginner', 'speaking'],
    objectives: [
      'Nhận diện các lời chào cơ bản',
      'Dùng được câu giới thiệu tên ngắn',
      'Hiểu hội thoại chào hỏi đầu tiên',
    ],
    vocabularies: [
      ['vocab-ni-hao', '你好', 'nǐ hǎo', 'Xin chào', '你好，我叫小明。', 'Nǐ hǎo, wǒ jiào Xiǎomíng.', 'Xin chào, tôi tên là Tiểu Minh.'],
      ['vocab-ni', '你', 'nǐ', 'Bạn', '你好吗？', 'Nǐ hǎo ma?', 'Bạn khỏe không?'],
      ['vocab-hao', '好', 'hǎo', 'Tốt', '我很好。', 'Wǒ hěn hǎo.', 'Tôi rất khỏe.'],
      ['vocab-zai-jian', '再见', 'zài jiàn', 'Tạm biệt', '老师，再见。', 'Lǎoshī, zài jiàn.', 'Tạm biệt thầy/cô.'],
      ['vocab-xie-xie', '谢谢', 'xièxie', 'Cảm ơn', '谢谢你。', 'Xièxie nǐ.', 'Cảm ơn bạn.'],
      ['vocab-bu-ke-qi', '不客气', 'bú kè qi', 'Không có gì', '不客气。', 'Bú kè qi.', 'Không có gì.'],
      ['vocab-dui-bu-qi', '对不起', 'duì bu qǐ', 'Xin lỗi', '对不起，老师。', 'Duì bu qǐ, lǎoshī.', 'Em xin lỗi thầy/cô.'],
      ['vocab-mei-guan-xi', '没关系', 'méi guān xi', 'Không sao', '没关系。', 'Méi guān xi.', 'Không sao.'],
    ],
    sentencePatterns: [
      ['pattern-wo-jiao', '我叫 + tên', 'wǒ jiào + tên', 'Tôi tên là...', 'Dùng để giới thiệu tên ngắn gọn.', [['我叫小明。', 'Wǒ jiào Xiǎomíng.', 'Tôi tên là Tiểu Minh.']]],
      ['pattern-ni-hao-ma', '你好吗？', 'nǐ hǎo ma?', 'Bạn khỏe không?', 'Dùng để hỏi thăm sau lời chào.', [['你好吗？', 'Nǐ hǎo ma?', 'Bạn khỏe không?']]],
      ['pattern-wo-hen-hao', '我很好。', 'wǒ hěn hǎo.', 'Tôi rất khỏe.', 'Câu trả lời đơn giản khi được hỏi thăm.', [['我很好，谢谢。', 'Wǒ hěn hǎo, xièxie.', 'Tôi rất khỏe, cảm ơn.']]],
      ['pattern-hen-gao-xing', '很高兴认识你。', 'hěn gāo xìng rèn shi nǐ.', 'Rất vui được biết bạn.', 'Dùng khi mới làm quen.', [['很高兴认识你。', 'Hěn gāo xìng rèn shi nǐ.', 'Rất vui được biết bạn.']]],
    ],
    dialogues: [
      ['dialogue-greeting-1', 'A', 'Lan', '你好！', 'Nǐ hǎo!', 'Xin chào!', 1],
      ['dialogue-greeting-2', 'B', 'Học viên B', '你好，我叫小明。', 'Nǐ hǎo, wǒ jiào Xiǎomíng.', 'Xin chào, tôi tên là Tiểu Minh.', 2],
      ['dialogue-greeting-3', 'A', 'Lan', '很高兴认识你。', 'Hěn gāo xìng rèn shi nǐ.', 'Rất vui được biết bạn.', 3],
      ['dialogue-greeting-4', 'B', 'Học viên B', '我也很高兴。', 'Wǒ yě hěn gāo xìng.', 'Tôi cũng rất vui.', 4],
    ],
    practiceQuestions: [
      ['question-greeting-1', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], '“你好” nghĩa là gì?', '你好', 'nǐ hǎo', ['Xin chào', 'Tạm biệt', 'Cảm ơn', 'Xin lỗi'], 'Xin chào', '你好 nghĩa là xin chào.', 1],
      ['question-greeting-2', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], 'Chọn nghĩa đúng của 谢谢 [xièxie].', '谢谢', 'xièxie', ['Cảm ơn', 'Không sao', 'Bạn', 'Tốt'], 'Cảm ơn', '谢谢 [xièxie] nghĩa là cảm ơn.', 2],
      ['question-greeting-3', 'fill_blank', 'pattern', ['practice'], 'Điền từ còn thiếu: 我 ___ 小明。', '我叫小明。', 'wǒ jiào Xiǎomíng.', [], '叫', 'Mẫu 我叫 + tên dùng để giới thiệu tên.', 3],
      ['question-greeting-4', 'sentence_order', 'pattern', ['practice'], 'Sắp xếp thành câu: Tôi rất khỏe.', '我很好。', 'wǒ hěn hǎo.', ['我', '很', '好'], ['我', '很', '好'], 'Thứ tự đúng là 我 + 很 + 好.', 4],
      ['question-greeting-5', 'listening_choice', 'listening', ['practice', 'quiz'], 'Nghe/đọc mẫu và chọn nghĩa đúng.', '再见', 'zài jiàn', ['Tạm biệt', 'Xin chào', 'Cảm ơn', 'Không có gì'], 'Tạm biệt', '再见 nghĩa là tạm biệt.', 5],
      ['question-greeting-6', 'multiple_choice', 'pattern', ['quiz'], 'Câu nào dùng để nói “Rất vui được biết bạn”?', '很高兴认识你。', 'hěn gāo xìng rèn shi nǐ.', ['很高兴认识你。', '我很好。', '不客气。', '对不起。'], '很高兴认识你。', '很高兴认识你 là câu dùng khi mới làm quen.', 6],
    ],
  },
  {
    id: 'lesson-numbers-1-10',
    topicId: 'topic-beginner-foundation',
    slug: 'numbers-1-10',
    titleVi: 'Số đếm 1-10',
    titleHanzi: '数字 1-10',
    pinyin: 'shùzì yī dào shí',
    descriptionVi: 'Học cách đọc và dùng các số cơ bản từ 1 đến 10.',
    summaryVi: 'Nhận diện số Hán tự, pinyin và cách hỏi số lượng đơn giản.',
    level: 'beginner',
    status: 'published',
    sortOrder: 2,
    estimatedMinutes: 10,
    coverImageSource: staticImage(ASSETS.icons.learning.pinyin, 'Minh họa bài số đếm 1-10'),
    tags: ['numbers', 'beginner', 'counting'],
    objectives: [
      'Đọc được số từ 1 đến 10',
      'Ghép Hán tự với pinyin tương ứng',
      'Dùng mẫu câu hỏi số lượng đơn giản',
    ],
    vocabularies: [
      ['vocab-one', '一', 'yī', 'Một', '一个人。', 'Yí ge rén.', 'Một người.'],
      ['vocab-two', '二', 'èr', 'Hai', '二月。', 'Èr yuè.', 'Tháng hai.'],
      ['vocab-three', '三', 'sān', 'Ba', '三本书。', 'Sān běn shū.', 'Ba quyển sách.'],
      ['vocab-four', '四', 'sì', 'Bốn', '四个苹果。', 'Sì ge píngguǒ.', 'Bốn quả táo.'],
      ['vocab-five', '五', 'wǔ', 'Năm', '五分钟。', 'Wǔ fēnzhōng.', 'Năm phút.'],
      ['vocab-six', '六', 'liù', 'Sáu', '六点。', 'Liù diǎn.', 'Sáu giờ.'],
      ['vocab-seven', '七', 'qī', 'Bảy', '七天。', 'Qī tiān.', 'Bảy ngày.'],
      ['vocab-eight', '八', 'bā', 'Tám', '八个人。', 'Bā ge rén.', 'Tám người.'],
      ['vocab-nine', '九', 'jiǔ', 'Chín', '九本书。', 'Jiǔ běn shū.', 'Chín quyển sách.'],
      ['vocab-ten', '十', 'shí', 'Mười', '十块钱。', 'Shí kuài qián.', 'Mười đồng.'],
    ],
    sentencePatterns: [
      ['pattern-ji-ge', '几个 + danh từ？', 'jǐ ge + danh từ?', 'Mấy/có bao nhiêu...', 'Dùng để hỏi số lượng đơn giản.', [['几个人？', 'Jǐ ge rén?', 'Có mấy người?']]],
      ['pattern-yi-ge', '一个 + danh từ', 'yí ge + danh từ', 'Một...', 'Cách nói số lượng với lượng từ 个.', [['一个学生。', 'Yí ge xuésheng.', 'Một học sinh.']]],
      ['pattern-you-number', '有 + số + danh từ', 'yǒu + số + danh từ', 'Có ...', 'Dùng để nói có bao nhiêu vật/người.', [['我有三本书。', 'Wǒ yǒu sān běn shū.', 'Tôi có ba quyển sách.']]],
      ['pattern-number-dian', 'số + 点', 'số + diǎn', '... giờ', 'Dùng để nói giờ tròn cơ bản.', [['现在六点。', 'Xiànzài liù diǎn.', 'Bây giờ là sáu giờ.']]],
    ],
    dialogues: [
      ['dialogue-number-1', 'A', 'Lan', '你有几本书？', 'Nǐ yǒu jǐ běn shū?', 'Bạn có mấy quyển sách?', 1],
      ['dialogue-number-2', 'B', 'Học viên B', '我有三本书。', 'Wǒ yǒu sān běn shū.', 'Tôi có ba quyển sách.', 2],
      ['dialogue-number-3', 'A', 'Lan', '现在几点？', 'Xiànzài jǐ diǎn?', 'Bây giờ mấy giờ?', 3],
      ['dialogue-number-4', 'B', 'Học viên B', '现在六点。', 'Xiànzài liù diǎn.', 'Bây giờ sáu giờ.', 4],
    ],
    practiceQuestions: [
      ['question-number-1', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], '“三” nghĩa là gì?', '三', 'sān', ['Ba', 'Bốn', 'Sáu', 'Mười'], 'Ba', '三 đọc là sān, nghĩa là ba.', 1],
      ['question-number-2', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], 'Chọn pinyin đúng cho “八”.', '八', 'bā', ['bā', 'qī', 'jiǔ', 'shí'], 'bā', '八 đọc là bā.', 2],
      ['question-number-3', 'fill_blank', 'pattern', ['practice'], 'Điền số còn thiếu: 我有 ___ 本书。', '我有三本书。', 'wǒ yǒu sān běn shū.', [], '三', '三 là số ba.', 3],
      ['question-number-4', 'sentence_order', 'pattern', ['practice'], 'Sắp xếp thành câu: Tôi có ba quyển sách.', '我有三本书。', 'wǒ yǒu sān běn shū.', ['我', '有', '三', '本书'], ['我', '有', '三', '本书'], 'Thứ tự đúng là 我 + 有 + 三 + 本书.', 4],
      ['question-number-5', 'listening_choice', 'listening', ['practice', 'quiz'], 'Nghe/đọc mẫu và chọn nghĩa đúng.', '十', 'shí', ['Mười', 'Một', 'Bốn', 'Bảy'], 'Mười', '十 nghĩa là mười.', 5],
      ['question-number-6', 'multiple_choice', 'pattern', ['quiz'], '“现在六点” nghĩa là gì?', '现在六点。', 'xiànzài liù diǎn.', ['Bây giờ sáu giờ', 'Tôi có sáu sách', 'Có mấy người', 'Sáu ngày'], 'Bây giờ sáu giờ', '点 dùng để nói giờ.', 6],
    ],
  },
  {
    id: 'lesson-my-family',
    topicId: 'topic-family-introduction',
    slug: 'my-family',
    titleVi: 'Gia đình của tôi',
    titleHanzi: '我的家人',
    pinyin: 'wǒ de jiārén',
    descriptionVi: 'Học từ vựng và mẫu câu giới thiệu thành viên gia đình.',
    summaryVi: 'Gọi tên người thân và nói câu ngắn về gia đình của mình.',
    level: 'beginner',
    status: 'published',
    sortOrder: 3,
    estimatedMinutes: 15,
    coverImageSource: staticImage(ASSETS.icons.learning.vocabulary, 'Minh họa bài gia đình của tôi'),
    tags: ['family', 'beginner', 'introduction'],
    objectives: [
      'Gọi tên một số thành viên gia đình',
      'Nói “đây là...” và “gia đình tôi có...”',
      'Hiểu hội thoại giới thiệu gia đình ngắn',
    ],
    vocabularies: [
      ['vocab-jia-ren', '家人', 'jiā rén', 'Người nhà', '我的家人。', 'Wǒ de jiārén.', 'Người nhà của tôi.'],
      ['vocab-ba-ba', '爸爸', 'bà ba', 'Bố', '这是我爸爸。', 'Zhè shì wǒ bàba.', 'Đây là bố tôi.'],
      ['vocab-ma-ma', '妈妈', 'mā ma', 'Mẹ', '这是我妈妈。', 'Zhè shì wǒ māma.', 'Đây là mẹ tôi.'],
      ['vocab-ge-ge', '哥哥', 'gē ge', 'Anh trai', '我有哥哥。', 'Wǒ yǒu gēge.', 'Tôi có anh trai.'],
      ['vocab-jie-jie', '姐姐', 'jiě jie', 'Chị gái', '我姐姐很好。', 'Wǒ jiějie hěn hǎo.', 'Chị gái tôi rất tốt.'],
      ['vocab-di-di', '弟弟', 'dì di', 'Em trai', '这是我弟弟。', 'Zhè shì wǒ dìdi.', 'Đây là em trai tôi.'],
      ['vocab-mei-mei', '妹妹', 'mèi mei', 'Em gái', '我妹妹很可爱。', 'Wǒ mèimei hěn kě ài.', 'Em gái tôi rất đáng yêu.'],
      ['vocab-wo', '我', 'wǒ', 'Tôi', '我是学生。', 'Wǒ shì xuésheng.', 'Tôi là học sinh.'],
    ],
    sentencePatterns: [
      ['pattern-zhe-shi', '这是 + người/vật', 'zhè shì + người/vật', 'Đây là...', 'Dùng để giới thiệu người hoặc vật gần mình.', [['这是我妈妈。', 'Zhè shì wǒ māma.', 'Đây là mẹ tôi.']]],
      ['pattern-wo-de', '我的 + danh từ', 'wǒ de + danh từ', '... của tôi', 'Dùng để nói sự sở hữu đơn giản.', [['我的家人。', 'Wǒ de jiārén.', 'Người nhà của tôi.']]],
      ['pattern-wo-you', '我有 + người/vật', 'wǒ yǒu + người/vật', 'Tôi có...', 'Dùng để nói mình có ai/cái gì.', [['我有一个妹妹。', 'Wǒ yǒu yí ge mèimei.', 'Tôi có một em gái.']]],
      ['pattern-ta-shi', '他/她是 + danh từ', 'tā shì + danh từ', 'Anh ấy/cô ấy là...', 'Dùng để giới thiệu người khác.', [['她是我姐姐。', 'Tā shì wǒ jiějie.', 'Cô ấy là chị gái tôi.']]],
    ],
    dialogues: [
      ['dialogue-family-1', 'A', 'Lan', '这是你的家人吗？', 'Zhè shì nǐ de jiārén ma?', 'Đây là người nhà của bạn à?', 1],
      ['dialogue-family-2', 'B', 'Học viên B', '是，这是我爸爸。', 'Shì, zhè shì wǒ bàba.', 'Đúng, đây là bố tôi.', 2],
      ['dialogue-family-3', 'A', 'Lan', '她是谁？', 'Tā shì shéi?', 'Cô ấy là ai?', 3],
      ['dialogue-family-4', 'B', 'Học viên B', '她是我姐姐。', 'Tā shì wǒ jiějie.', 'Cô ấy là chị gái tôi.', 4],
    ],
    practiceQuestions: [
      ['question-family-1', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], '“妈妈” nghĩa là gì?', '妈妈', 'mā ma', ['Mẹ', 'Bố', 'Anh trai', 'Em gái'], 'Mẹ', '妈妈 nghĩa là mẹ.', 1],
      ['question-family-2', 'multiple_choice', 'vocabulary', ['practice', 'quiz'], 'Chọn nghĩa đúng của “家人”.', '家人', 'jiā rén', ['Người nhà', 'Học sinh', 'Số mười', 'Xin chào'], 'Người nhà', '家人 nghĩa là người nhà.', 2],
      ['question-family-3', 'fill_blank', 'pattern', ['practice'], 'Điền từ còn thiếu: 这是我 ___。', '这是我爸爸。', 'zhè shì wǒ bàba.', [], '爸爸', '爸爸 nghĩa là bố.', 3],
      ['question-family-4', 'sentence_order', 'pattern', ['practice'], 'Sắp xếp thành câu: Đây là mẹ tôi.', '这是我妈妈。', 'zhè shì wǒ māma.', ['这', '是', '我', '妈妈'], ['这', '是', '我', '妈妈'], 'Thứ tự đúng là 这 + 是 + 我 + 妈妈.', 4],
      ['question-family-5', 'listening_choice', 'listening', ['practice', 'quiz'], 'Nghe/đọc mẫu và chọn nghĩa đúng.', '姐姐', 'jiě jie', ['Chị gái', 'Em trai', 'Mẹ', 'Bố'], 'Chị gái', '姐姐 nghĩa là chị gái.', 5],
      ['question-family-6', 'multiple_choice', 'pattern', ['quiz'], '“她是我姐姐” nghĩa là gì?', '她是我姐姐。', 'tā shì wǒ jiějie.', ['Cô ấy là chị gái tôi', 'Đây là bố tôi', 'Tôi có em gái', 'Tôi là học sinh'], 'Cô ấy là chị gái tôi', '她是我姐姐 dùng để giới thiệu chị gái.', 6],
    ],
  },
]

function addTimestamps(data, FieldValue) {
  return {
    ...data,
    createdAt: data.createdAt || FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    publishedAt: data.publishedAt || FieldValue.serverTimestamp(),
  }
}

function vocabularyFromTuple(lessonId, item, index, FieldValue, lessonStatus = 'published') {
  const [id, hanzi, pinyin, meaningVi, exampleHanzi, examplePinyin, exampleMeaningVi] = item
  const lookup = buildOfficialVocabularyLookupKeys({ hanzi, pinyin, meaningVi })
  return addTimestamps({
    id,
    lessonId,
    hanzi,
    pinyin,
    meaningVi,
    displayText: `${hanzi} [${pinyin}]`,
    wordType: 'word',
    aliasesVi: lookup.viAccentedKeys,
    aliasesNoTone: lookup.viNoToneKeys,
    viAccentedKeys: lookup.viAccentedKeys,
    viNoToneKeys: lookup.viNoToneKeys,
    zhKeys: lookup.zhKeys,
    pinyinKeys: lookup.pinyinKeys,
    lookupKeys: lookup.lookupKeys,
    normalizationVersion: 2,
    lessonStatus,
    sortOrder: index + 1,
    examples: [{ hanzi: exampleHanzi, pinyin: examplePinyin, meaningVi: exampleMeaningVi }],
    imageSource: noneImage(`Từ vựng ${meaningVi}`),
  }, FieldValue)
}

function patternFromTuple(lessonId, item, index, FieldValue) {
  const [id, patternHanzi, patternPinyin, meaningVi, explanationVi, examples] = item
  return addTimestamps({
    id,
    lessonId,
    patternHanzi,
    patternPinyin,
    meaningVi,
    explanationVi,
    displayText: `${patternHanzi} [${patternPinyin}]`,
    sortOrder: index + 1,
    examples: examples.map(([hanzi, pinyin, exampleMeaningVi]) => ({ hanzi, pinyin, meaningVi: exampleMeaningVi })),
  }, FieldValue)
}

function dialogueFromTuple(lessonId, item, _index, FieldValue) {
  const [id, speaker, speakerLabelVi, lineHanzi, linePinyin, lineMeaningVi, sortOrder] = item
  return addTimestamps({
    id,
    lessonId,
    speaker,
    speakerLabelVi,
    lineHanzi,
    linePinyin,
    lineDisplayText: linePinyin ? `${lineHanzi} [${linePinyin}]` : lineHanzi,
    lineMeaningVi,
    sortOrder,
  }, FieldValue)
}

function questionFromTuple(lessonId, item, _index, FieldValue) {
  const [id, type, skillType, usage, promptVi, promptHanzi, promptPinyin, options, correctAnswer, explanationVi, sortOrder] = item
  return addTimestamps({
    id,
    lessonId,
    type,
    skillType,
    usage,
    promptVi,
    promptHanzi,
    promptPinyin,
    promptDisplayText: promptPinyin ? `${promptHanzi} [${promptPinyin}]` : promptHanzi,
    options,
    correctAnswer,
    explanationVi,
    sortOrder,
    imageSource: noneImage(`Câu hỏi ${promptVi}`),
  }, FieldValue)
}

async function setDocs(collectionRef, docs) {
  for (const item of docs) {
    await collectionRef.doc(item.id).set(item, { merge: true })
  }
}

export async function seedLearningData() {
  const { db, FieldValue } = initializeFirebaseAdmin()
  const summary = {
    topics: 0,
    lessons: 0,
    vocabularies: 0,
    sentencePatterns: 0,
    dialogues: 0,
    practiceQuestions: 0,
  }

  for (const topic of topics) {
    await db.collection('topics').doc(topic.id).set(addTimestamps(topic, FieldValue), { merge: true })
    summary.topics += 1
  }

  for (const lesson of lessons) {
    const lessonRef = db.collection('lessons').doc(lesson.id)
    const vocabularies = lesson.vocabularies.map((item, index) => (
      vocabularyFromTuple(lesson.id, item, index, FieldValue, lesson.status)
    ))
    const sentencePatterns = lesson.sentencePatterns.map((item, index) => patternFromTuple(lesson.id, item, index, FieldValue))
    const dialogues = lesson.dialogues.map((item, index) => dialogueFromTuple(lesson.id, item, index, FieldValue))
    const practiceQuestions = lesson.practiceQuestions.map((item, index) => questionFromTuple(lesson.id, item, index, FieldValue))

    const lessonDocument = addTimestamps({
      id: lesson.id,
      topicId: lesson.topicId,
      slug: lesson.slug,
      titleVi: lesson.titleVi,
      titleHanzi: lesson.titleHanzi,
      pinyin: lesson.pinyin,
      descriptionVi: lesson.descriptionVi,
      summaryVi: lesson.summaryVi,
      level: lesson.level,
      status: lesson.status,
      sortOrder: lesson.sortOrder,
      estimatedMinutes: lesson.estimatedMinutes,
      vocabularyCount: vocabularies.length,
      patternCount: sentencePatterns.length,
      dialogueCount: dialogues.length,
      questionCount: practiceQuestions.length,
      coverImageSource: lesson.coverImageSource,
      tags: lesson.tags,
      objectives: lesson.objectives,
    }, FieldValue)

    await lessonRef.set(lessonDocument, { merge: true })
    await setDocs(lessonRef.collection('vocabularies'), vocabularies)
    await setDocs(lessonRef.collection('sentencePatterns'), sentencePatterns)
    await setDocs(lessonRef.collection('dialogues'), dialogues)
    await setDocs(lessonRef.collection('practiceQuestions'), practiceQuestions)

    summary.lessons += 1
    summary.vocabularies += vocabularies.length
    summary.sentencePatterns += sentencePatterns.length
    summary.dialogues += dialogues.length
    summary.practiceQuestions += practiceQuestions.length
  }

  console.log('Seed learning data completed.')
  console.log(`Topics written: ${summary.topics}`)
  console.log(`Lessons written: ${summary.lessons}`)
  console.log(`Vocabularies written: ${summary.vocabularies}`)
  console.log(`Sentence patterns written: ${summary.sentencePatterns}`)
  console.log(`Dialogues written: ${summary.dialogues}`)
  console.log(`Practice questions written: ${summary.practiceQuestions}`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedLearningData().catch(handleSeedScriptError)
}
