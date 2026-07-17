import { pathToFileURL } from 'node:url'

import { ASSETS } from '../src/constants/assets.js'
import {
  LEARNING_LEVELS,
  LEARNING_STATUSES,
  QUESTION_SKILL_TYPES,
  QUESTION_TYPES,
  QUESTION_USAGE,
} from '../src/constants/learning.js'
import { COLLECTIONS } from '../src/services/firestore/firestore-paths.js'
import { buildOfficialVocabularyLookupKeys } from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import { handleSeedScriptError, initializeFirebaseAdmin } from './firebase-admin-init.mjs'

const QT = QUESTION_TYPES
const QS = QUESTION_SKILL_TYPES
const QU = QUESTION_USAGE

const TARGET = Object.freeze({
  topics: 5,
  lessons: 15,
  vocabulariesPerLesson: 12,
  sentencePatternsPerLesson: 6,
  dialoguesPerLesson: 3,
  practiceQuestionsPerLesson: 10,
})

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

const browserTts = (text) => ({
  type: 'browser_tts',
  lang: 'zh-CN',
  text: text || null,
  audioId: null,
  provider: null,
  generatedAt: null,
  cached: false,
})

const topicRows = [
  {
    id: 'topic-foundation',
    titleVi: 'Nền tảng nhập môn',
    titleHanzi: '入门基础',
    pinyin: 'rùmén jīchǔ',
    descriptionVi: 'Làm quen với chào hỏi, số đếm và cách tự giới thiệu bằng tiếng Trung giản thể.',
  },
  {
    id: 'topic-daily-communication',
    titleVi: 'Giao tiếp hằng ngày',
    titleHanzi: '日常交流',
    pinyin: 'rìcháng jiāoliú',
    descriptionVi: 'Học cách hỏi thăm, nói thời gian và kể các hoạt động thường ngày.',
  },
  {
    id: 'topic-family-people',
    titleVi: 'Gia đình và con người',
    titleHanzi: '家庭和人物',
    pinyin: 'jiātíng hé rénwù',
    descriptionVi: 'Mở rộng vốn từ về gia đình, nghề nghiệp và miêu tả người thân.',
  },
  {
    id: 'topic-food-shopping',
    titleVi: 'Ăn uống và mua sắm',
    titleHanzi: '饮食和购物',
    pinyin: 'yǐnshí hé gòuwù',
    descriptionVi: 'Thực hành gọi món, hỏi giá và mua sắm trong tình huống đời thường.',
  },
  {
    id: 'topic-school-travel',
    titleVi: 'Trường học và đi lại',
    titleHanzi: '学校和出行',
    pinyin: 'xuéxiào hé chūxíng',
    descriptionVi: 'Học từ vựng lớp học, địa điểm, hỏi đường và phương tiện đi lại.',
  },
]

const parseRows = (rows, keys) =>
  rows.map((row, index) => {
    const values = row.split('|').map((value) => value.trim())
    if (values.length !== keys.length) {
      throw new Error(`Seed row ${index + 1} expected ${keys.length} columns but received ${values.length}: ${row}`)
    }
    return Object.fromEntries(keys.map((key, keyIndex) => [key, values[keyIndex]]))
  })

const vocabularyRows = (rows) => parseRows(rows, ['hanzi', 'pinyin', 'meaningVi', 'wordType'])

const patternRows = (rows) =>
  parseRows(rows, [
    'patternHanzi',
    'patternPinyin',
    'meaningVi',
    'explanationVi',
    'exampleHanzi',
    'examplePinyin',
    'exampleVi',
  ])

const dialogueRows = (rows) =>
  parseRows(rows, ['speaker', 'speakerLabelVi', 'lineHanzi', 'linePinyin', 'lineMeaningVi'])

const lessonRows = [
  {
    topicId: 'topic-foundation',
    id: 'lesson-greetings-basic',
    titleVi: 'Chào hỏi cơ bản',
    titleHanzi: '打招呼',
    pinyin: 'dǎ zhāohu',
    descriptionVi: 'Học lời chào, cảm ơn, xin lỗi và tạm biệt trong các cuộc gặp đầu tiên.',
    vocab: vocabularyRows([
      '你好|nǐ hǎo|xin chào|phrase',
      '您好|nín hǎo|xin chào trang trọng|phrase',
      '早上好|zǎoshang hǎo|chào buổi sáng|phrase',
      '晚上好|wǎnshang hǎo|chào buổi tối|phrase',
      '再见|zàijiàn|tạm biệt|phrase',
      '谢谢|xièxie|cảm ơn|verb',
      '不客气|bú kèqi|không có gì|phrase',
      '对不起|duìbuqǐ|xin lỗi|phrase',
      '没关系|méi guānxi|không sao|phrase',
      '请|qǐng|mời, xin hãy|verb',
      '先生|xiānsheng|ông, ngài|noun',
      '老师|lǎoshī|giáo viên|noun',
    ]),
    patterns: patternRows([
      '你好！|nǐ hǎo|Xin chào!|Dùng khi gặp người khác trong tình huống thân thiện.|你好，老师！|nǐ hǎo, lǎoshī|Em chào thầy/cô!',
      '你好吗？|nǐ hǎo ma|Bạn khỏe không?|Thêm 吗 để tạo câu hỏi có/không.|你好吗？|nǐ hǎo ma|Bạn khỏe không?',
      '我很好。|wǒ hěn hǎo|Tôi rất khỏe.|Dùng 我 + 很 + tính từ để nói trạng thái.|我很好，谢谢。|wǒ hěn hǎo, xièxie|Tôi rất khỏe, cảm ơn.',
      '谢谢你。|xièxie nǐ|Cảm ơn bạn.|Dùng để cảm ơn trực tiếp một người.|谢谢你，朋友。|xièxie nǐ, péngyou|Cảm ơn bạn nhé.',
      '对不起。|duìbuqǐ|Xin lỗi.|Dùng khi muốn xin lỗi một cách lịch sự.|对不起，老师。|duìbuqǐ, lǎoshī|Em xin lỗi thầy/cô.',
      '再见！|zàijiàn|Tạm biệt!|Dùng khi kết thúc cuộc gặp.|老师，再见！|lǎoshī, zàijiàn|Tạm biệt thầy/cô!',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你好，老师！|nǐ hǎo, lǎoshī|Em chào thầy/cô!',
      'B|Giáo viên|你好！你好吗？|nǐ hǎo! nǐ hǎo ma|Chào em! Em khỏe không?',
      'A|Lan|我很好，谢谢。|wǒ hěn hǎo, xièxie|Em rất khỏe, cảm ơn ạ.',
    ]),
  },
  {
    topicId: 'topic-foundation',
    id: 'lesson-numbers-age',
    titleVi: 'Số đếm và tuổi',
    titleHanzi: '数字和年龄',
    pinyin: 'shùzì hé niánlíng',
    descriptionVi: 'Nhận biết số 1–10 và nói tuổi bằng mẫu câu đơn giản.',
    vocab: vocabularyRows([
      '一|yī|một|number',
      '二|èr|hai|number',
      '三|sān|ba|number',
      '四|sì|bốn|number',
      '五|wǔ|năm|number',
      '六|liù|sáu|number',
      '七|qī|bảy|number',
      '八|bā|tám|number',
      '九|jiǔ|chín|number',
      '十|shí|mười|number',
      '岁|suì|tuổi|measure',
      '几|jǐ|mấy, bao nhiêu|question',
    ]),
    patterns: patternRows([
      '我十岁。|wǒ shí suì|Tôi mười tuổi.|Dùng số + 岁 để nói tuổi.|我十岁。|wǒ shí suì|Tôi mười tuổi.',
      '你几岁？|nǐ jǐ suì|Bạn mấy tuổi?|几 dùng để hỏi số lượng nhỏ.|你几岁？|nǐ jǐ suì|Bạn mấy tuổi?',
      '我有三个本子。|wǒ yǒu sān ge běnzi|Tôi có ba quyển vở.|Dùng 有 để nói mình có gì.|我有三个本子。|wǒ yǒu sān ge běnzi|Tôi có ba quyển vở.',
      '一共十个。|yígòng shí ge|Tổng cộng mười cái.|一共 dùng để nói tổng số.|一共十个。|yígòng shí ge|Tổng cộng mười cái.',
      '不是二，是三。|bú shì èr, shì sān|Không phải hai, là ba.|Dùng 不是…是… để sửa thông tin.|不是二，是三。|bú shì èr, shì sān|Không phải hai, là ba.',
      '这是几？|zhè shì jǐ|Đây là số mấy?|Dùng 这是几 để hỏi con số.|这是几？|zhè shì jǐ|Đây là số mấy?',
    ]),
    dialogues: dialogueRows([
      'A|Minh|你几岁？|nǐ jǐ suì|Bạn mấy tuổi?',
      'B|Lan|我十岁。你呢？|wǒ shí suì. nǐ ne|Tôi mười tuổi. Còn bạn?',
      'A|Minh|我九岁。|wǒ jiǔ suì|Tôi chín tuổi.',
    ]),
  },
  {
    topicId: 'topic-foundation',
    id: 'lesson-self-introduction',
    titleVi: 'Giới thiệu bản thân',
    titleHanzi: '自我介绍',
    pinyin: 'zìwǒ jièshào',
    descriptionVi: 'Tập nói tên, quốc tịch, vai trò và một vài thông tin cá nhân cơ bản.',
    vocab: vocabularyRows([
      '我|wǒ|tôi|pronoun',
      '你|nǐ|bạn|pronoun',
      '他|tā|anh ấy|pronoun',
      '她|tā|cô ấy|pronoun',
      '叫|jiào|tên là, gọi là|verb',
      '名字|míngzi|tên|noun',
      '是|shì|là|verb',
      '中国|Zhōngguó|Trung Quốc|noun',
      '越南|Yuènán|Việt Nam|noun',
      '学生|xuésheng|học sinh, sinh viên|noun',
      '朋友|péngyou|bạn bè|noun',
      '也|yě|cũng|adverb',
    ]),
    patterns: patternRows([
      '我叫安。|wǒ jiào Ān|Tôi tên là An.|Dùng 我叫 + tên để giới thiệu tên.|我叫安。|wǒ jiào Ān|Tôi tên là An.',
      '我的名字是兰。|wǒ de míngzi shì Lán|Tên của tôi là Lan.|的 biểu thị sở hữu: 我的名字 là tên của tôi.|我的名字是兰。|wǒ de míngzi shì Lán|Tên của tôi là Lan.',
      '我是学生。|wǒ shì xuésheng|Tôi là học sinh.|Dùng 是 để nói thân phận hoặc nghề nghiệp.|我是学生。|wǒ shì xuésheng|Tôi là học sinh.',
      '我来自越南。|wǒ láizì Yuènán|Tôi đến từ Việt Nam.|来自 dùng để nói nơi đến hoặc quê quán.|我来自越南。|wǒ láizì Yuènán|Tôi đến từ Việt Nam.',
      '他是我的朋友。|tā shì wǒ de péngyou|Anh ấy là bạn của tôi.|Dùng 他/她 để giới thiệu người khác.|她是我的朋友。|tā shì wǒ de péngyou|Cô ấy là bạn của tôi.',
      '我也是学生。|wǒ yě shì xuésheng|Tôi cũng là học sinh.|也 đứng trước động từ để nói “cũng”.|我也是学生。|wǒ yě shì xuésheng|Tôi cũng là học sinh.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你好，我叫兰。|nǐ hǎo, wǒ jiào Lán|Xin chào, tôi tên là Lan.',
      'B|An|你好，我叫安。我来自越南。|nǐ hǎo, wǒ jiào Ān. wǒ láizì Yuènán|Xin chào, tôi tên là An. Tôi đến từ Việt Nam.',
      'A|Lan|我也是越南学生。|wǒ yě shì Yuènán xuésheng|Tôi cũng là học sinh Việt Nam.',
    ]),
  },
  {
    topicId: 'topic-daily-communication',
    id: 'lesson-feelings-health',
    titleVi: 'Hỏi thăm và cảm xúc',
    titleHanzi: '问候和感受',
    pinyin: 'wènhòu hé gǎnshòu',
    descriptionVi: 'Nói mình khỏe, bận, mệt, vui, đói hoặc khát trong giao tiếp hằng ngày.',
    vocab: vocabularyRows([
      '好吗|hǎo ma|có khỏe không|phrase',
      '很|hěn|rất|adverb',
      '忙|máng|bận|adjective',
      '累|lèi|mệt|adjective',
      '开心|kāixīn|vui|adjective',
      '难过|nánguò|buồn|adjective',
      '饿|è|đói|adjective',
      '渴|kě|khát|adjective',
      '身体|shēntǐ|cơ thể, sức khỏe|noun',
      '舒服|shūfu|dễ chịu, khỏe|adjective',
      '生病|shēngbìng|bị ốm|verb',
      '休息|xiūxi|nghỉ ngơi|verb',
    ]),
    patterns: patternRows([
      '你今天好吗？|nǐ jīntiān hǎo ma|Hôm nay bạn khỏe không?|Thêm 今天 để hỏi tình trạng hôm nay.|你今天好吗？|nǐ jīntiān hǎo ma|Hôm nay bạn khỏe không?',
      '我很忙。|wǒ hěn máng|Tôi rất bận.|很 thường đứng trước tính từ.|我很忙。|wǒ hěn máng|Tôi rất bận.',
      '我不累。|wǒ bú lèi|Tôi không mệt.|不 đứng trước tính từ để phủ định.|我不累。|wǒ bú lèi|Tôi không mệt.',
      '我有点儿饿。|wǒ yǒu diǎnr è|Tôi hơi đói.|有点儿 diễn tả mức độ hơi/khá.|我有点儿饿。|wǒ yǒu diǎnr è|Tôi hơi đói.',
      '你要休息吗？|nǐ yào xiūxi ma|Bạn muốn nghỉ không?|要 + động từ diễn tả muốn/lựa chọn.|你要休息吗？|nǐ yào xiūxi ma|Bạn muốn nghỉ không?',
      '身体很舒服。|shēntǐ hěn shūfu|Cơ thể rất dễ chịu.|Dùng 身体 để nói về sức khỏe.|身体很舒服。|shēntǐ hěn shūfu|Cơ thể rất dễ chịu.',
    ]),
    dialogues: dialogueRows([
      'A|Minh|你今天好吗？|nǐ jīntiān hǎo ma|Hôm nay bạn khỏe không?',
      'B|Lan|我很好，但是有点儿忙。|wǒ hěn hǎo, dànshì yǒu diǎnr máng|Tôi khỏe, nhưng hơi bận.',
      'A|Minh|那你要休息。|nà nǐ yào xiūxi|Vậy bạn nên nghỉ ngơi.',
    ]),
  },
  {
    topicId: 'topic-daily-communication',
    id: 'lesson-time-date',
    titleVi: 'Thời gian và ngày tháng',
    titleHanzi: '时间和日期',
    pinyin: 'shíjiān hé rìqī',
    descriptionVi: 'Hỏi và nói hôm nay, ngày mai, thứ trong tuần và giờ cơ bản.',
    vocab: vocabularyRows([
      '今天|jīntiān|hôm nay|time',
      '明天|míngtiān|ngày mai|time',
      '昨天|zuótiān|hôm qua|time',
      '现在|xiànzài|bây giờ|time',
      '点|diǎn|giờ|measure',
      '分|fēn|phút|measure',
      '星期|xīngqī|tuần, thứ|noun',
      '月|yuè|tháng|noun',
      '日|rì|ngày|noun',
      '早上|zǎoshang|buổi sáng|time',
      '中午|zhōngwǔ|buổi trưa|time',
      '晚上|wǎnshang|buổi tối|time',
    ]),
    patterns: patternRows([
      '今天星期一。|jīntiān xīngqī yī|Hôm nay là thứ Hai.|Dùng 星期 + số để nói thứ trong tuần.|今天星期一。|jīntiān xīngqī yī|Hôm nay là thứ Hai.',
      '现在八点。|xiànzài bā diǎn|Bây giờ là tám giờ.|Dùng số + 点 để nói giờ chẵn.|现在八点。|xiànzài bā diǎn|Bây giờ là tám giờ.',
      '现在八点十分。|xiànzài bā diǎn shí fēn|Bây giờ là tám giờ mười phút.|点 đứng trước 分 khi nói giờ phút.|现在八点十分。|xiànzài bā diǎn shí fēn|Bây giờ là tám giờ mười phút.',
      '明天见。|míngtiān jiàn|Hẹn gặp ngày mai.|Thời gian thường đứng trước động từ.|明天见。|míngtiān jiàn|Hẹn gặp ngày mai.',
      '你什么时候上课？|nǐ shénme shíhou shàngkè|Khi nào bạn đi học?|什么时候 dùng để hỏi thời gian.|你什么时候上课？|nǐ shénme shíhou shàngkè|Khi nào bạn đi học?',
      '我早上学习。|wǒ zǎoshang xuéxí|Tôi học vào buổi sáng.|Dùng buổi trong ngày trước động từ.|我早上学习。|wǒ zǎoshang xuéxí|Tôi học vào buổi sáng.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|现在几点？|xiànzài jǐ diǎn|Bây giờ mấy giờ?',
      'B|Minh|现在八点十分。|xiànzài bā diǎn shí fēn|Bây giờ là tám giờ mười phút.',
      'A|Lan|好，我们早上上课。|hǎo, wǒmen zǎoshang shàngkè|Được, chúng ta học buổi sáng.',
    ]),
  },
  {
    topicId: 'topic-daily-communication',
    id: 'lesson-daily-routine',
    titleVi: 'Hoạt động trong ngày',
    titleHanzi: '日常活动',
    pinyin: 'rìcháng huódòng',
    descriptionVi: 'Kể các hoạt động quen thuộc như ăn cơm, học bài, về nhà và ngủ.',
    vocab: vocabularyRows([
      '起床|qǐchuáng|thức dậy|verb',
      '吃饭|chīfàn|ăn cơm|verb',
      '喝水|hē shuǐ|uống nước|verb',
      '上课|shàngkè|vào lớp, học trên lớp|verb',
      '学习|xuéxí|học tập|verb',
      '工作|gōngzuò|làm việc|verb',
      '回家|huí jiā|về nhà|verb',
      '睡觉|shuìjiào|ngủ|verb',
      '看书|kàn shū|đọc sách|verb',
      '听音乐|tīng yīnyuè|nghe nhạc|verb',
      '做作业|zuò zuòyè|làm bài tập|verb',
      '运动|yùndòng|vận động, thể thao|verb',
    ]),
    patterns: patternRows([
      '我早上起床。|wǒ zǎoshang qǐchuáng|Tôi thức dậy buổi sáng.|Thời gian có thể đứng trước động từ.|我早上起床。|wǒ zǎoshang qǐchuáng|Tôi thức dậy buổi sáng.',
      '我在家学习。|wǒ zài jiā xuéxí|Tôi học ở nhà.|在 + địa điểm + động từ nói nơi diễn ra hành động.|我在家学习。|wǒ zài jiā xuéxí|Tôi học ở nhà.',
      '我喜欢看书。|wǒ xǐhuan kàn shū|Tôi thích đọc sách.|喜欢 + động từ/noun để nói sở thích.|我喜欢看书。|wǒ xǐhuan kàn shū|Tôi thích đọc sách.',
      '我不听音乐。|wǒ bù tīng yīnyuè|Tôi không nghe nhạc.|不 phủ định hành động hiện tại hoặc thói quen.|我不听音乐。|wǒ bù tīng yīnyuè|Tôi không nghe nhạc.',
      '你做作业吗？|nǐ zuò zuòyè ma|Bạn làm bài tập không?|吗 biến câu trần thuật thành câu hỏi.|你做作业吗？|nǐ zuò zuòyè ma|Bạn làm bài tập không?',
      '晚上我睡觉。|wǎnshang wǒ shuìjiào|Buổi tối tôi ngủ.|Thời gian cũng có thể đứng đầu câu.|晚上我睡觉。|wǎnshang wǒ shuìjiào|Buổi tối tôi ngủ.',
    ]),
    dialogues: dialogueRows([
      'A|An|你早上做什么？|nǐ zǎoshang zuò shénme|Buổi sáng bạn làm gì?',
      'B|Lan|我起床，吃饭，然后上课。|wǒ qǐchuáng, chīfàn, ránhòu shàngkè|Tôi thức dậy, ăn cơm, rồi đi học.',
      'A|An|晚上你看书吗？|wǎnshang nǐ kàn shū ma|Buổi tối bạn có đọc sách không?',
    ]),
  },
  {
    topicId: 'topic-family-people',
    id: 'lesson-family-members',
    titleVi: 'Thành viên gia đình',
    titleHanzi: '家庭成员',
    pinyin: 'jiātíng chéngyuán',
    descriptionVi: 'Gọi tên các thành viên trong gia đình và nói gia đình có mấy người.',
    vocab: vocabularyRows([
      '家|jiā|nhà, gia đình|noun',
      '爸爸|bàba|bố|noun',
      '妈妈|māma|mẹ|noun',
      '哥哥|gēge|anh trai|noun',
      '姐姐|jiějie|chị gái|noun',
      '弟弟|dìdi|em trai|noun',
      '妹妹|mèimei|em gái|noun',
      '爷爷|yéye|ông nội|noun',
      '奶奶|nǎinai|bà nội|noun',
      '孩子|háizi|trẻ con, con|noun',
      '口|kǒu|khẩu, người trong gia đình|measure',
      '人|rén|người|noun',
    ]),
    patterns: patternRows([
      '我家有四口人。|wǒ jiā yǒu sì kǒu rén|Nhà tôi có bốn người.|口 thường dùng để đếm người trong gia đình.|我家有四口人。|wǒ jiā yǒu sì kǒu rén|Nhà tôi có bốn người.',
      '这是我爸爸。|zhè shì wǒ bàba|Đây là bố tôi.|这是 dùng để giới thiệu người hoặc vật gần mình.|这是我爸爸。|zhè shì wǒ bàba|Đây là bố tôi.',
      '她是我妈妈。|tā shì wǒ māma|Bà ấy là mẹ tôi.|她 dùng cho nữ, 他 dùng cho nam.|她是我妈妈。|tā shì wǒ māma|Bà ấy là mẹ tôi.',
      '我没有哥哥。|wǒ méiyǒu gēge|Tôi không có anh trai.|没有 phủ định 有.|我没有哥哥。|wǒ méiyǒu gēge|Tôi không có anh trai.',
      '你家有几口人？|nǐ jiā yǒu jǐ kǒu rén|Nhà bạn có mấy người?|几口人 hỏi số thành viên gia đình.|你家有几口人？|nǐ jiā yǒu jǐ kǒu rén|Nhà bạn có mấy người?',
      '我有一个妹妹。|wǒ yǒu yí ge mèimei|Tôi có một em gái.|一个 dùng trước danh từ người/vật phổ biến.|我有一个妹妹。|wǒ yǒu yí ge mèimei|Tôi có một em gái.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你家有几口人？|nǐ jiā yǒu jǐ kǒu rén|Nhà bạn có mấy người?',
      'B|Minh|我家有四口人：爸爸、妈妈、妹妹和我。|wǒ jiā yǒu sì kǒu rén: bàba, māma, mèimei hé wǒ|Nhà tôi có bốn người: bố, mẹ, em gái và tôi.',
      'A|Lan|我家也有四口人。|wǒ jiā yě yǒu sì kǒu rén|Nhà tôi cũng có bốn người.',
    ]),
  },
  {
    topicId: 'topic-family-people',
    id: 'lesson-jobs-basic',
    titleVi: 'Nghề nghiệp cơ bản',
    titleHanzi: '基本职业',
    pinyin: 'jīběn zhíyè',
    descriptionVi: 'Hỏi và nói nghề nghiệp quen thuộc của bản thân và người thân.',
    vocab: vocabularyRows([
      '医生|yīshēng|bác sĩ|noun',
      '老师|lǎoshī|giáo viên|noun',
      '学生|xuésheng|học sinh, sinh viên|noun',
      '工程师|gōngchéngshī|kỹ sư|noun',
      '司机|sījī|tài xế|noun',
      '护士|hùshi|y tá|noun',
      '商人|shāngrén|doanh nhân|noun',
      '厨师|chúshī|đầu bếp|noun',
      '警察|jǐngchá|cảnh sát|noun',
      '工作|gōngzuò|công việc, làm việc|noun',
      '公司|gōngsī|công ty|noun',
      '医院|yīyuàn|bệnh viện|noun',
    ]),
    patterns: patternRows([
      '你做什么工作？|nǐ zuò shénme gōngzuò|Bạn làm nghề gì?|Dùng 做什么工作 để hỏi nghề nghiệp.|你做什么工作？|nǐ zuò shénme gōngzuò|Bạn làm nghề gì?',
      '我是老师。|wǒ shì lǎoshī|Tôi là giáo viên.|是 nối chủ ngữ với nghề nghiệp.|我是老师。|wǒ shì lǎoshī|Tôi là giáo viên.',
      '我爸爸是医生。|wǒ bàba shì yīshēng|Bố tôi là bác sĩ.|Có thể đặt người thân làm chủ ngữ.|我爸爸是医生。|wǒ bàba shì yīshēng|Bố tôi là bác sĩ.',
      '她在医院工作。|tā zài yīyuàn gōngzuò|Cô ấy làm việc ở bệnh viện.|在 + nơi chốn + 工作 nói nơi làm việc.|她在医院工作。|tā zài yīyuàn gōngzuò|Cô ấy làm việc ở bệnh viện.',
      '他不是司机。|tā bú shì sījī|Anh ấy không phải tài xế.|不是 phủ định câu dùng 是.|他不是司机。|tā bú shì sījī|Anh ấy không phải tài xế.',
      '我想当工程师。|wǒ xiǎng dāng gōngchéngshī|Tôi muốn làm kỹ sư.|想当 dùng để nói nghề muốn trở thành.|我想当工程师。|wǒ xiǎng dāng gōngchéngshī|Tôi muốn làm kỹ sư.',
    ]),
    dialogues: dialogueRows([
      'A|An|你妈妈做什么工作？|nǐ māma zuò shénme gōngzuò|Mẹ bạn làm nghề gì?',
      'B|Lan|她是护士，在医院工作。|tā shì hùshi, zài yīyuàn gōngzuò|Mẹ tôi là y tá, làm việc ở bệnh viện.',
      'A|An|我爸爸是司机。|wǒ bàba shì sījī|Bố tôi là tài xế.',
    ]),
  },
  {
    topicId: 'topic-family-people',
    id: 'lesson-describing-people',
    titleVi: 'Miêu tả người thân',
    titleHanzi: '描述人物',
    pinyin: 'miáoshù rénwù',
    descriptionVi: 'Dùng tính từ đơn giản để miêu tả ngoại hình và tính cách của người thân.',
    vocab: vocabularyRows([
      '高|gāo|cao|adjective',
      '矮|ǎi|thấp|adjective',
      '胖|pàng|mập|adjective',
      '瘦|shòu|gầy|adjective',
      '漂亮|piàoliang|xinh đẹp|adjective',
      '帅|shuài|đẹp trai|adjective',
      '年轻|niánqīng|trẻ|adjective',
      '老|lǎo|già, lớn tuổi|adjective',
      '头发|tóufa|tóc|noun',
      '眼睛|yǎnjing|mắt|noun',
      '友好|yǒuhǎo|thân thiện|adjective',
      '聪明|cōngming|thông minh|adjective',
    ]),
    patterns: patternRows([
      '他很高。|tā hěn gāo|Anh ấy rất cao.|很 đứng trước tính từ trong câu miêu tả.|他很高。|tā hěn gāo|Anh ấy rất cao.',
      '她不胖。|tā bú pàng|Cô ấy không mập.|不 phủ định tính từ.|她不胖。|tā bú pàng|Cô ấy không mập.',
      '我妈妈很漂亮。|wǒ māma hěn piàoliang|Mẹ tôi rất đẹp.|Có thể dùng người thân làm chủ ngữ.|我妈妈很漂亮。|wǒ māma hěn piàoliang|Mẹ tôi rất đẹp.',
      '他有黑头发。|tā yǒu hēi tóufa|Anh ấy có tóc đen.|有 dùng để nói đặc điểm có trên người.|他有黑头发。|tā yǒu hēi tóufa|Anh ấy có tóc đen.',
      '她的眼睛很大。|tā de yǎnjing hěn dà|Mắt của cô ấy rất to.|的 nối người sở hữu với bộ phận cơ thể.|她的眼睛很大。|tā de yǎnjing hěn dà|Mắt cô ấy rất to.',
      '我的朋友很友好。|wǒ de péngyou hěn yǒuhǎo|Bạn của tôi rất thân thiện.|Dùng tính từ để nói tính cách.|我的朋友很友好。|wǒ de péngyou hěn yǒuhǎo|Bạn của tôi rất thân thiện.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你哥哥高吗？|nǐ gēge gāo ma|Anh trai bạn có cao không?',
      'B|Minh|他很高，也很聪明。|tā hěn gāo, yě hěn cōngming|Anh ấy rất cao, cũng rất thông minh.',
      'A|Lan|你的家人很友好。|nǐ de jiārén hěn yǒuhǎo|Người nhà bạn rất thân thiện.',
    ]),
  },
  {
    topicId: 'topic-food-shopping',
    id: 'lesson-food-drinks-basic',
    titleVi: 'Đồ ăn và đồ uống',
    titleHanzi: '食物和饮料',
    pinyin: 'shíwù hé yǐnliào',
    descriptionVi: 'Nhận biết món ăn, đồ uống phổ biến và nói sở thích ăn uống cơ bản.',
    vocab: vocabularyRows([
      '米饭|mǐfàn|cơm trắng|noun',
      '面条|miàntiáo|mì sợi|noun',
      '包子|bāozi|bánh bao|noun',
      '饺子|jiǎozi|sủi cảo|noun',
      '水|shuǐ|nước|noun',
      '茶|chá|trà|noun',
      '咖啡|kāfēi|cà phê|noun',
      '牛奶|niúnǎi|sữa bò|noun',
      '鸡蛋|jīdàn|trứng gà|noun',
      '水果|shuǐguǒ|trái cây|noun',
      '蔬菜|shūcài|rau củ|noun',
      '好吃|hǎochī|ngon|adjective',
    ]),
    patterns: patternRows([
      '我喜欢米饭。|wǒ xǐhuan mǐfàn|Tôi thích cơm.|喜欢 + danh từ để nói món mình thích.|我喜欢米饭。|wǒ xǐhuan mǐfàn|Tôi thích cơm.',
      '你喝茶吗？|nǐ hē chá ma|Bạn uống trà không?|喝 dùng với đồ uống.|你喝茶吗？|nǐ hē chá ma|Bạn uống trà không?',
      '我不喝咖啡。|wǒ bù hē kāfēi|Tôi không uống cà phê.|不 đứng trước động từ để phủ định.|我不喝咖啡。|wǒ bù hē kāfēi|Tôi không uống cà phê.',
      '这个包子很好吃。|zhège bāozi hěn hǎochī|Cái bánh bao này rất ngon.|这个 chỉ vật ở gần người nói.|这个包子很好吃。|zhège bāozi hěn hǎochī|Cái bánh bao này rất ngon.',
      '我要一杯水。|wǒ yào yì bēi shuǐ|Tôi muốn một cốc nước.|要 dùng khi gọi hoặc muốn món gì.|我要一杯水。|wǒ yào yì bēi shuǐ|Tôi muốn một cốc nước.',
      '请给我牛奶。|qǐng gěi wǒ niúnǎi|Xin cho tôi sữa.|请 làm câu yêu cầu lịch sự hơn.|请给我牛奶。|qǐng gěi wǒ niúnǎi|Xin cho tôi sữa.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你喜欢吃什么？|nǐ xǐhuan chī shénme|Bạn thích ăn gì?',
      'B|An|我喜欢面条和饺子。|wǒ xǐhuan miàntiáo hé jiǎozi|Tôi thích mì và sủi cảo.',
      'A|Lan|我想喝一杯茶。|wǒ xiǎng hē yì bēi chá|Tôi muốn uống một cốc trà.',
    ]),
  },
  {
    topicId: 'topic-food-shopping',
    id: 'lesson-ordering-food',
    titleVi: 'Gọi món trong quán ăn',
    titleHanzi: '点菜',
    pinyin: 'diǎn cài',
    descriptionVi: 'Thực hành gọi món, nói số lượng, hỏi món được đề xuất và thanh toán.',
    vocab: vocabularyRows([
      '菜单|càidān|thực đơn|noun',
      '服务员|fúwùyuán|nhân viên phục vụ|noun',
      '点菜|diǎn cài|gọi món|verb',
      '要|yào|muốn, cần|verb',
      '一个|yí ge|một cái|measure',
      '两个|liǎng ge|hai cái|measure',
      '碗|wǎn|bát|measure',
      '杯|bēi|cốc, ly|measure',
      '辣|là|cay|adjective',
      '甜|tián|ngọt|adjective',
      '买单|mǎidān|thanh toán|verb',
      '推荐|tuījiàn|giới thiệu, đề xuất|verb',
    ]),
    patterns: patternRows([
      '我要点菜。|wǒ yào diǎn cài|Tôi muốn gọi món.|要 + động từ diễn tả ý muốn.|我要点菜。|wǒ yào diǎn cài|Tôi muốn gọi món.',
      '请给我菜单。|qǐng gěi wǒ càidān|Xin đưa tôi thực đơn.|请给我 dùng để yêu cầu lịch sự.|请给我菜单。|qǐng gěi wǒ càidān|Xin đưa tôi thực đơn.',
      '我要一碗面条。|wǒ yào yì wǎn miàntiáo|Tôi muốn một bát mì.|碗 là lượng từ cho đồ ăn trong bát.|我要一碗面条。|wǒ yào yì wǎn miàntiáo|Tôi muốn một bát mì.',
      '这个菜辣吗？|zhège cài là ma|Món này có cay không?|Dùng tính từ + 吗 để hỏi đặc điểm.|这个菜辣吗？|zhège cài là ma|Món này có cay không?',
      '你推荐什么？|nǐ tuījiàn shénme|Bạn đề xuất món gì?|什么 hỏi thông tin về sự vật.|你推荐什么？|nǐ tuījiàn shénme|Bạn đề xuất món gì?',
      '我要买单。|wǒ yào mǎidān|Tôi muốn thanh toán.|买单 dùng khi gọi thanh toán ở quán ăn.|我要买单。|wǒ yào mǎidān|Tôi muốn thanh toán.',
    ]),
    dialogues: dialogueRows([
      'A|Khách|服务员，请给我菜单。|fúwùyuán, qǐng gěi wǒ càidān|Phục vụ ơi, xin đưa tôi thực đơn.',
      'B|Phục vụ|好的。你要点什么？|hǎo de. nǐ yào diǎn shénme|Vâng. Bạn muốn gọi món gì?',
      'A|Khách|我要一碗面条和一杯水。|wǒ yào yì wǎn miàntiáo hé yì bēi shuǐ|Tôi muốn một bát mì và một cốc nước.',
    ]),
  },
  {
    topicId: 'topic-food-shopping',
    id: 'lesson-shopping-price',
    titleVi: 'Hỏi giá và mua đồ',
    titleHanzi: '问价格和买东西',
    pinyin: 'wèn jiàgé hé mǎi dōngxi',
    descriptionVi: 'Hỏi giá, nói đắt/rẻ và mua đồ bằng câu ngắn dễ dùng.',
    vocab: vocabularyRows([
      '多少钱|duōshao qián|bao nhiêu tiền|question',
      '价格|jiàgé|giá cả|noun',
      '贵|guì|đắt|adjective',
      '便宜|piányi|rẻ|adjective',
      '元|yuán|nhân dân tệ|measure',
      '块|kuài|đồng, tệ khẩu ngữ|measure',
      '钱|qián|tiền|noun',
      '这个|zhège|cái này|pronoun',
      '那个|nàge|cái kia|pronoun',
      '喜欢|xǐhuan|thích|verb',
      '买|mǎi|mua|verb',
      '衣服|yīfu|quần áo|noun',
    ]),
    patterns: patternRows([
      '这个多少钱？|zhège duōshao qián|Cái này bao nhiêu tiền?|多少钱 dùng để hỏi giá.|这个多少钱？|zhège duōshao qián|Cái này bao nhiêu tiền?',
      '这个十块。|zhège shí kuài|Cái này mười tệ.|块 thường dùng trong khẩu ngữ khi nói tiền.|这个十块。|zhège shí kuài|Cái này mười tệ.',
      '太贵了。|tài guì le|Đắt quá.|太 + tính từ + 了 diễn tả mức độ quá.|太贵了。|tài guì le|Đắt quá.',
      '便宜一点儿。|piányi yìdiǎnr|Rẻ hơn một chút.|一点儿 nghĩa là một chút.|便宜一点儿。|piányi yìdiǎnr|Rẻ hơn một chút.',
      '我要买这个。|wǒ yào mǎi zhège|Tôi muốn mua cái này.|要买 dùng để nói ý định mua.|我要买这个。|wǒ yào mǎi zhège|Tôi muốn mua cái này.',
      '我喜欢那件衣服。|wǒ xǐhuan nà jiàn yīfu|Tôi thích bộ quần áo kia.|那 chỉ vật xa hơn người nói.|我喜欢那件衣服。|wǒ xǐhuan nà jiàn yīfu|Tôi thích bộ quần áo kia.',
    ]),
    dialogues: dialogueRows([
      'A|Khách|这个多少钱？|zhège duōshao qián|Cái này bao nhiêu tiền?',
      'B|Người bán|这个十块，很便宜。|zhège shí kuài, hěn piányi|Cái này mười tệ, rất rẻ.',
      'A|Khách|好，我要买这个。|hǎo, wǒ yào mǎi zhège|Được, tôi muốn mua cái này.',
    ]),
  },
  {
    topicId: 'topic-school-travel',
    id: 'lesson-school-items',
    titleVi: 'Đồ dùng học tập',
    titleHanzi: '学习用品',
    pinyin: 'xuéxí yòngpǐn',
    descriptionVi: 'Gọi tên đồ dùng trong lớp và nói mình có hoặc cần đồ học tập.',
    vocab: vocabularyRows([
      '学校|xuéxiào|trường học|noun',
      '教室|jiàoshì|phòng học|noun',
      '书|shū|sách|noun',
      '本子|běnzi|vở|noun',
      '笔|bǐ|bút|noun',
      '书包|shūbāo|cặp sách|noun',
      '桌子|zhuōzi|bàn|noun',
      '椅子|yǐzi|ghế|noun',
      '手机|shǒujī|điện thoại|noun',
      '电脑|diànnǎo|máy tính|noun',
      '作业|zuòyè|bài tập|noun',
      '汉语|Hànyǔ|tiếng Hán, tiếng Trung|noun',
    ]),
    patterns: patternRows([
      '这是我的书。|zhè shì wǒ de shū|Đây là sách của tôi.|的 biểu thị sở hữu.|这是我的书。|zhè shì wǒ de shū|Đây là sách của tôi.',
      '我有一支笔。|wǒ yǒu yì zhī bǐ|Tôi có một cây bút.|支 là lượng từ thường dùng với bút.|我有一支笔。|wǒ yǒu yì zhī bǐ|Tôi có một cây bút.',
      '我的书包在教室。|wǒ de shūbāo zài jiàoshì|Cặp sách của tôi ở phòng học.|在 dùng để nói vị trí.|我的书包在教室。|wǒ de shūbāo zài jiàoshì|Cặp sách của tôi ở phòng học.',
      '请看书。|qǐng kàn shū|Xin hãy đọc sách.|请 + động từ là mệnh lệnh lịch sự.|请看书。|qǐng kàn shū|Xin hãy đọc sách.',
      '我学习汉语。|wǒ xuéxí Hànyǔ|Tôi học tiếng Trung.|学习 + môn học/ngôn ngữ.|我学习汉语。|wǒ xuéxí Hànyǔ|Tôi học tiếng Trung.',
      '你有作业吗？|nǐ yǒu zuòyè ma|Bạn có bài tập không?|有 + danh từ + 吗 để hỏi có hay không.|你有作业吗？|nǐ yǒu zuòyè ma|Bạn có bài tập không?',
    ]),
    dialogues: dialogueRows([
      'A|Lan|这是你的书吗？|zhè shì nǐ de shū ma|Đây là sách của bạn phải không?',
      'B|An|是，这是我的汉语书。|shì, zhè shì wǒ de Hànyǔ shū|Đúng, đây là sách tiếng Trung của tôi.',
      'A|Lan|我的笔在书包里。|wǒ de bǐ zài shūbāo lǐ|Bút của tôi ở trong cặp sách.',
    ]),
  },
  {
    topicId: 'topic-school-travel',
    id: 'lesson-places-directions',
    titleVi: 'Địa điểm và hỏi đường',
    titleHanzi: '地点和问路',
    pinyin: 'dìdiǎn hé wènlù',
    descriptionVi: 'Hỏi địa điểm, nói trái/phải/trước/sau và chỉ đường đơn giản.',
    vocab: vocabularyRows([
      '这里|zhèlǐ|ở đây|place',
      '那里|nàlǐ|ở đó|place',
      '哪儿|nǎr|ở đâu|question',
      '左边|zuǒbian|bên trái|place',
      '右边|yòubian|bên phải|place',
      '前面|qiánmiàn|phía trước|place',
      '后面|hòumiàn|phía sau|place',
      '直走|zhí zǒu|đi thẳng|verb',
      '转弯|zhuǎn wān|rẽ|verb',
      '车站|chēzhàn|trạm xe|noun',
      '商店|shāngdiàn|cửa hàng|noun',
      '洗手间|xǐshǒujiān|nhà vệ sinh|noun',
    ]),
    patterns: patternRows([
      '洗手间在哪儿？|xǐshǒujiān zài nǎr|Nhà vệ sinh ở đâu?|在哪儿 dùng để hỏi vị trí.|洗手间在哪儿？|xǐshǒujiān zài nǎr|Nhà vệ sinh ở đâu?',
      '商店在左边。|shāngdiàn zài zuǒbian|Cửa hàng ở bên trái.|在 + phương vị để nói vị trí.|商店在左边。|shāngdiàn zài zuǒbian|Cửa hàng ở bên trái.',
      '请直走。|qǐng zhí zǒu|Xin hãy đi thẳng.|请 làm lời chỉ dẫn lịch sự hơn.|请直走。|qǐng zhí zǒu|Xin hãy đi thẳng.',
      '往右转。|wǎng yòu zhuǎn|Rẽ sang phải.|往 + hướng + 转 dùng để chỉ hướng rẽ.|往右转。|wǎng yòu zhuǎn|Rẽ sang phải.',
      '车站在前面。|chēzhàn zài qiánmiàn|Trạm xe ở phía trước.|前面 diễn tả vị trí phía trước.|车站在前面。|chēzhàn zài qiánmiàn|Trạm xe ở phía trước.',
      '这里不是学校。|zhèlǐ bú shì xuéxiào|Ở đây không phải trường học.|不是 phủ định danh tính địa điểm.|这里不是学校。|zhèlǐ bú shì xuéxiào|Ở đây không phải trường học.',
    ]),
    dialogues: dialogueRows([
      'A|Khách|请问，车站在哪儿？|qǐngwèn, chēzhàn zài nǎr|Xin hỏi, trạm xe ở đâu?',
      'B|Người đi đường|请直走，然后往右转。|qǐng zhí zǒu, ránhòu wǎng yòu zhuǎn|Xin đi thẳng, sau đó rẽ phải.',
      'A|Khách|谢谢！|xièxie|Cảm ơn!',
    ]),
  },
  {
    topicId: 'topic-school-travel',
    id: 'lesson-transport-basic',
    titleVi: 'Phương tiện đi lại',
    titleHanzi: '交通工具',
    pinyin: 'jiāotōng gōngjù',
    descriptionVi: 'Nói các phương tiện phổ biến và cách đi đến trường, nhà hoặc nhà ga.',
    vocab: vocabularyRows([
      '车|chē|xe|noun',
      '公交车|gōngjiāochē|xe buýt|noun',
      '地铁|dìtiě|tàu điện ngầm|noun',
      '出租车|chūzūchē|taxi|noun',
      '自行车|zìxíngchē|xe đạp|noun',
      '飞机|fēijī|máy bay|noun',
      '火车|huǒchē|tàu hỏa|noun',
      '走路|zǒulù|đi bộ|verb',
      '去|qù|đi|verb',
      '来|lái|đến|verb',
      '到|dào|đến tới|verb',
      '票|piào|vé|noun',
    ]),
    patterns: patternRows([
      '我坐公交车。|wǒ zuò gōngjiāochē|Tôi đi xe buýt.|坐 dùng với phương tiện giao thông.|我坐公交车。|wǒ zuò gōngjiāochē|Tôi đi xe buýt.',
      '你怎么去学校？|nǐ zěnme qù xuéxiào|Bạn đi đến trường bằng cách nào?|怎么 hỏi cách thức thực hiện.|你怎么去学校？|nǐ zěnme qù xuéxiào|Bạn đi đến trường bằng cách nào?',
      '我走路去学校。|wǒ zǒulù qù xuéxiào|Tôi đi bộ đến trường.|走路 + 去 + nơi chốn nói đi bộ đến đâu.|我走路去学校。|wǒ zǒulù qù xuéxiào|Tôi đi bộ đến trường.',
      '地铁站到了。|dìtiě zhàn dào le|Đã đến ga tàu điện ngầm.|到了 diễn tả đã đến nơi.|地铁站到了。|dìtiě zhàn dào le|Đã đến ga tàu điện ngầm.',
      '我要买票。|wǒ yào mǎi piào|Tôi muốn mua vé.|买票 dùng khi mua vé đi lại.|我要买票。|wǒ yào mǎi piào|Tôi muốn mua vé.',
      '他坐火车来。|tā zuò huǒchē lái|Anh ấy đến bằng tàu hỏa.|坐 + phương tiện + 来 nói đến bằng gì.|他坐火车来。|tā zuò huǒchē lái|Anh ấy đến bằng tàu hỏa.',
    ]),
    dialogues: dialogueRows([
      'A|Lan|你怎么去学校？|nǐ zěnme qù xuéxiào|Bạn đi đến trường bằng cách nào?',
      'B|Minh|我坐公交车去学校。你呢？|wǒ zuò gōngjiāochē qù xuéxiào. nǐ ne|Tôi đi xe buýt đến trường. Còn bạn?',
      'A|Lan|我走路去学校。|wǒ zǒulù qù xuéxiào|Tôi đi bộ đến trường.',
    ]),
  },
]

const slugFromId = (id, prefix) => id.replace(new RegExp(`^${prefix}-`), '')

const pad2 = (value) => String(value).padStart(2, '0')

const unique = (items) => [...new Set(items.filter(Boolean))]

const genericMeaningDistractors = [
  'Tôi học tiếng Trung.',
  'Tôi muốn mua cái này.',
  'Bạn khỏe không?',
  'Cảm ơn bạn.',
  'Nhà tôi có bốn người.',
]

const rotate = (items, amount) => {
  const offset = amount % items.length
  return [...items.slice(offset), ...items.slice(0, offset)]
}

const choiceOptions = (correctAnswer, distractors, seed = 0) =>
  rotate(unique([correctAnswer, ...distractors]).slice(0, 4), seed)

const sentenceTokens = (sentence) => {
  const clean = sentence.replace(/[，。？！、：]/g, '')
  return clean.match(/.{1,2}/g) || [clean]
}

const vocabularyExample = (item) => {
  if (item.wordType === 'verb') {
    return {
      hanzi: `我${item.hanzi}。`,
      pinyin: `wǒ ${item.pinyin}.`,
      meaningVi: `Tôi ${item.meaningVi}.`,
    }
  }

  if (item.wordType === 'adjective') {
    return {
      hanzi: `我很${item.hanzi}。`,
      pinyin: `wǒ hěn ${item.pinyin}.`,
      meaningVi: `Tôi rất ${item.meaningVi}.`,
    }
  }

  return {
    hanzi: `这是${item.hanzi}。`,
    pinyin: `zhè shì ${item.pinyin}.`,
    meaningVi: `Đây là “${item.meaningVi}”.`,
  }
}

const toTopic = (row, index) => ({
  id: row.id,
  slug: slugFromId(row.id, 'topic'),
  titleVi: row.titleVi,
  titleHanzi: row.titleHanzi,
  pinyin: row.pinyin,
  descriptionVi: row.descriptionVi,
  level: LEARNING_LEVELS.BEGINNER,
  status: LEARNING_STATUSES.PUBLISHED,
  sortOrder: index + 1,
  iconSource: staticImage(ASSETS.icons.learning.topic, row.titleVi),
  lessonCount: TARGET.lessons / TARGET.topics,
})

const buildPracticeQuestionDefinitions = (lesson) => {
  const v = lesson.vocabularies
  const p = lesson.sentencePatterns
  const d = lesson.dialogues
  const meanings = v.map((item) => item.meaningVi)
  const hanzi = v.map((item) => item.hanzi)
  const patternMeanings = p.map((item) => item.meaningVi)

  return [
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.VOCABULARY,
      usage: QU.PRACTICE,
      promptVi: `“${v[0].hanzi}” nghĩa là gì?`,
      promptHanzi: v[0].hanzi,
      promptPinyin: v[0].pinyin,
      options: choiceOptions(v[0].meaningVi, meanings.slice(1), 0),
      correctAnswer: v[0].meaningVi,
      explanationVi: `“${v[0].hanzi}” đọc là ${v[0].pinyin}, nghĩa là “${v[0].meaningVi}”.`,
    },
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.VOCABULARY,
      usage: QU.PRACTICE,
      promptVi: `Từ nào có nghĩa là “${v[1].meaningVi}”?`,
      promptHanzi: v[1].meaningVi,
      promptPinyin: v[1].pinyin,
      options: choiceOptions(v[1].hanzi, hanzi.filter((item) => item !== v[1].hanzi), 1),
      correctAnswer: v[1].hanzi,
      explanationVi: `“${v[1].meaningVi}” trong bài này là “${v[1].hanzi}”.`,
    },
    {
      type: QT.FILL_BLANK,
      skillType: QS.VOCABULARY,
      usage: QU.PRACTICE,
      promptVi: `Điền từ tiếng Trung phù hợp với nghĩa “${v[2].meaningVi}”.`,
      promptHanzi: '____',
      promptPinyin: v[2].pinyin,
      options: [],
      correctAnswer: v[2].hanzi,
      explanationVi: `Đáp án đúng là “${v[2].hanzi}” (${v[2].pinyin}).`,
    },
    {
      type: QT.LISTENING_CHOICE,
      skillType: QS.LISTENING,
      usage: QU.PRACTICE,
      promptVi: `Nghe “${v[3].hanzi}” và chọn nghĩa đúng.`,
      promptHanzi: v[3].hanzi,
      promptPinyin: v[3].pinyin,
      options: choiceOptions(v[3].meaningVi, meanings.filter((item) => item !== v[3].meaningVi), 2),
      correctAnswer: v[3].meaningVi,
      explanationVi: `Âm đọc ${v[3].pinyin} tương ứng với “${v[3].meaningVi}”.`,
    },
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.PATTERN,
      usage: QU.PRACTICE,
      promptVi: `Mẫu câu “${p[0].patternHanzi}” dùng để làm gì?`,
      promptHanzi: p[0].patternHanzi,
      promptPinyin: p[0].patternPinyin,
      options: choiceOptions(p[0].meaningVi, patternMeanings.slice(1), 3),
      correctAnswer: p[0].meaningVi,
      explanationVi: p[0].explanationVi,
    },
    {
      type: QT.FILL_BLANK,
      skillType: QS.PATTERN,
      usage: QU.PRACTICE,
      promptVi: `Hoàn thành mẫu câu có nghĩa: “${p[1].meaningVi}”.`,
      promptHanzi: '____',
      promptPinyin: p[1].patternPinyin,
      options: [],
      correctAnswer: p[1].patternHanzi,
      explanationVi: `Mẫu đúng là “${p[1].patternHanzi}” (${p[1].patternPinyin}).`,
    },
    {
      type: QT.SENTENCE_ORDER,
      skillType: QS.PATTERN,
      usage: QU.PRACTICE,
      promptVi: `Sắp xếp các phần để tạo câu: “${p[2].exampleVi}”.`,
      promptHanzi: p[2].exampleHanzi,
      promptPinyin: p[2].examplePinyin,
      options: rotate(sentenceTokens(p[2].exampleHanzi), 1),
      correctAnswer: p[2].exampleHanzi,
      explanationVi: `Thứ tự đúng là “${p[2].exampleHanzi}” (${p[2].examplePinyin}).`,
    },
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.DIALOGUE,
      usage: QU.QUIZ,
      promptVi: `Trong hội thoại, câu “${d[0].lineHanzi}” nghĩa là gì?`,
      promptHanzi: d[0].lineHanzi,
      promptPinyin: d[0].linePinyin,
      options: choiceOptions(d[0].lineMeaningVi, [d[1].lineMeaningVi, d[2].lineMeaningVi, p[3].meaningVi], 0),
      correctAnswer: d[0].lineMeaningVi,
      explanationVi: `Câu này đọc là ${d[0].linePinyin}.`,
    },
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.READING,
      usage: QU.QUIZ,
      promptVi: `Đọc câu “${p[4].exampleHanzi}” và chọn nghĩa đúng.`,
      promptHanzi: p[4].exampleHanzi,
      promptPinyin: p[4].examplePinyin,
      options: choiceOptions(p[4].exampleVi, [p[0].exampleVi, p[2].exampleVi, d[1].lineMeaningVi, ...genericMeaningDistractors], 1),
      correctAnswer: p[4].exampleVi,
      explanationVi: p[4].explanationVi,
    },
    {
      type: QT.MULTIPLE_CHOICE,
      skillType: QS.VOCABULARY,
      usage: QU.QUIZ,
      promptVi: `Chọn pinyin đúng của “${v[4].hanzi}”.`,
      promptHanzi: v[4].hanzi,
      promptPinyin: v[4].pinyin,
      options: choiceOptions(v[4].pinyin, v.slice(5, 9).map((item) => item.pinyin), 2),
      correctAnswer: v[4].pinyin,
      explanationVi: `“${v[4].hanzi}” đọc là ${v[4].pinyin}.`,
    },
  ]
}

const toLesson = (row, index) => {
  const topicIndex = topicRows.findIndex((topic) => topic.id === row.topicId)
  const topicLessonIndex = lessonRows.filter((lesson, lessonIndex) => lesson.topicId === row.topicId && lessonIndex <= index).length
  const vocabularies = row.vocab.map((item, itemIndex) => ({
    ...item,
    id: `${row.id}-vocab-${pad2(itemIndex + 1)}`,
    lessonId: row.id,
    sortOrder: itemIndex + 1,
    examples: [vocabularyExample(item)],
  }))
  const sentencePatterns = row.patterns.map((item, itemIndex) => ({
    ...item,
    id: `${row.id}-pattern-${pad2(itemIndex + 1)}`,
    lessonId: row.id,
    sortOrder: itemIndex + 1,
    examples: [
      {
        hanzi: item.exampleHanzi,
        pinyin: item.examplePinyin,
        meaningVi: item.exampleVi,
      },
    ],
  }))
  const dialogues = row.dialogues.map((item, itemIndex) => ({
    ...item,
    id: `${row.id}-dialogue-${pad2(itemIndex + 1)}`,
    lessonId: row.id,
    sortOrder: itemIndex + 1,
  }))

  const lesson = {
    id: row.id,
    topicId: row.topicId,
    slug: slugFromId(row.id, 'lesson'),
    titleVi: row.titleVi,
    titleHanzi: row.titleHanzi,
    pinyin: row.pinyin,
    descriptionVi: row.descriptionVi,
    summaryVi: `${row.titleVi}: ${row.descriptionVi}`,
    level: LEARNING_LEVELS.BEGINNER,
    status: LEARNING_STATUSES.PUBLISHED,
    sortOrder: topicIndex * (TARGET.lessons / TARGET.topics) + topicLessonIndex,
    estimatedMinutes: 18,
    vocabularyCount: TARGET.vocabulariesPerLesson,
    patternCount: TARGET.sentencePatternsPerLesson,
    dialogueCount: TARGET.dialoguesPerLesson,
    questionCount: TARGET.practiceQuestionsPerLesson,
    coverImageSource: staticImage(ASSETS.icons.learning.lesson, row.titleVi),
    tags: ['beginner', 'vietnamese-support', slugFromId(row.topicId, 'topic')],
    objectives: [
      `Nhận biết ${TARGET.vocabulariesPerLesson} từ/cụm từ chủ đề ${row.titleVi.toLowerCase()}.`,
      `Dùng ${TARGET.sentencePatternsPerLesson} mẫu câu ngắn trong tình huống quen thuộc.`,
      `Luyện đọc, nghe và trả lời ${TARGET.practiceQuestionsPerLesson} câu hỏi cơ bản.`,
    ],
    vocabularies,
    sentencePatterns,
    dialogues,
  }

  return {
    ...lesson,
    practiceQuestions: buildPracticeQuestionDefinitions(lesson).map((item, itemIndex) => ({
      ...item,
      id: `${row.id}-question-${pad2(itemIndex + 1)}`,
      lessonId: row.id,
      sortOrder: itemIndex + 1,
      imageSource: noneImage(`${row.titleVi} - câu hỏi ${itemIndex + 1}`),
      audioSource: browserTts(item.promptHanzi),
    })),
  }
}

export const beginnerSeedTopics = topicRows.map(toTopic)

export const beginnerSeedLessons = lessonRows.map(toLesson)

export function getBeginnerSeedSummary() {
  return {
    topics: beginnerSeedTopics.length,
    lessons: beginnerSeedLessons.length,
    vocabularies: beginnerSeedLessons.reduce((total, lesson) => total + lesson.vocabularies.length, 0),
    sentencePatterns: beginnerSeedLessons.reduce((total, lesson) => total + lesson.sentencePatterns.length, 0),
    dialogues: beginnerSeedLessons.reduce((total, lesson) => total + lesson.dialogues.length, 0),
    practiceQuestions: beginnerSeedLessons.reduce((total, lesson) => total + lesson.practiceQuestions.length, 0),
  }
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const assertUniqueIds = (items, label) => {
  const ids = items.map((item) => item.id)
  assert(new Set(ids).size === ids.length, `Duplicate ${label} IDs detected.`)
}

export function validateBeginnerSeedContent() {
  const summary = getBeginnerSeedSummary()
  const allowedQuestionTypes = new Set(Object.values(QUESTION_TYPES))
  const allowedSkillTypes = new Set(Object.values(QUESTION_SKILL_TYPES))
  const allowedUsages = new Set(Object.values(QUESTION_USAGE))

  assert(summary.topics === TARGET.topics, `Expected ${TARGET.topics} topics, received ${summary.topics}.`)
  assert(summary.lessons === TARGET.lessons, `Expected ${TARGET.lessons} lessons, received ${summary.lessons}.`)
  assert(summary.vocabularies === TARGET.lessons * TARGET.vocabulariesPerLesson, 'Unexpected vocabulary total.')
  assert(summary.sentencePatterns === TARGET.lessons * TARGET.sentencePatternsPerLesson, 'Unexpected sentence pattern total.')
  assert(summary.dialogues === TARGET.lessons * TARGET.dialoguesPerLesson, 'Unexpected dialogue total.')
  assert(summary.practiceQuestions === TARGET.lessons * TARGET.practiceQuestionsPerLesson, 'Unexpected practice question total.')

  assertUniqueIds(beginnerSeedTopics, 'topic')
  assertUniqueIds(beginnerSeedLessons, 'lesson')

  for (const topic of beginnerSeedTopics) {
    const lessonsForTopic = beginnerSeedLessons.filter((lesson) => lesson.topicId === topic.id)
    assert(lessonsForTopic.length === TARGET.lessons / TARGET.topics, `${topic.id} does not have 3 lessons.`)
    assert(topic.status === LEARNING_STATUSES.PUBLISHED, `${topic.id} must be published.`)
    assert(topic.level === LEARNING_LEVELS.BEGINNER, `${topic.id} must be beginner level.`)
  }

  for (const lesson of beginnerSeedLessons) {
    assert(beginnerSeedTopics.some((topic) => topic.id === lesson.topicId), `${lesson.id} references an unknown topic.`)
    assert(lesson.status === LEARNING_STATUSES.PUBLISHED, `${lesson.id} must be published.`)
    assert(lesson.level === LEARNING_LEVELS.BEGINNER, `${lesson.id} must be beginner level.`)
    assert(lesson.vocabularies.length === TARGET.vocabulariesPerLesson, `${lesson.id} must have 12 vocabularies.`)
    assert(lesson.sentencePatterns.length === TARGET.sentencePatternsPerLesson, `${lesson.id} must have 6 sentence patterns.`)
    assert(lesson.dialogues.length === TARGET.dialoguesPerLesson, `${lesson.id} must have 3 dialogue lines.`)
    assert(lesson.practiceQuestions.length === TARGET.practiceQuestionsPerLesson, `${lesson.id} must have 10 practice questions.`)
    assertUniqueIds(lesson.vocabularies, `${lesson.id} vocabulary`)
    assertUniqueIds(lesson.sentencePatterns, `${lesson.id} sentence pattern`)
    assertUniqueIds(lesson.dialogues, `${lesson.id} dialogue`)
    assertUniqueIds(lesson.practiceQuestions, `${lesson.id} practice question`)

    for (const vocabulary of lesson.vocabularies) {
      assert(vocabulary.hanzi && vocabulary.pinyin && vocabulary.meaningVi && vocabulary.wordType, `${vocabulary.id} has missing vocabulary fields.`)
    }

    for (const pattern of lesson.sentencePatterns) {
      assert(pattern.patternHanzi && pattern.patternPinyin && pattern.meaningVi && pattern.explanationVi, `${pattern.id} has missing pattern fields.`)
      assert(pattern.examples.length > 0, `${pattern.id} must include at least one example.`)
    }

    for (const dialogue of lesson.dialogues) {
      assert(dialogue.lineHanzi && dialogue.linePinyin && dialogue.lineMeaningVi, `${dialogue.id} has missing dialogue fields.`)
    }

    for (const question of lesson.practiceQuestions) {
      assert(allowedQuestionTypes.has(question.type), `${question.id} has unsupported question type ${question.type}.`)
      assert(allowedSkillTypes.has(question.skillType), `${question.id} has unsupported skill type ${question.skillType}.`)
      assert(allowedUsages.has(question.usage), `${question.id} has unsupported usage ${question.usage}.`)
      assert(question.promptVi && question.correctAnswer !== undefined, `${question.id} has missing question fields.`)
      if ([QT.MULTIPLE_CHOICE, QT.LISTENING_CHOICE].includes(question.type)) {
        assert(Array.isArray(question.options) && question.options.length >= 4, `${question.id} must have at least 4 options.`)
        assert(question.options.includes(question.correctAnswer), `${question.id} options must include the correct answer.`)
      }
    }
  }

  return summary
}

function addTimestamps(item, FieldValue) {
  return {
    ...item,
    updatedAt: FieldValue.serverTimestamp(),
    createdAt: item.createdAt || FieldValue.serverTimestamp(),
  }
}

function toVocabularyDocument(item, FieldValue, lessonStatus = LEARNING_STATUSES.PUBLISHED) {
  const lookup = buildOfficialVocabularyLookupKeys(item)
  return addTimestamps(
    {
      id: item.id,
      lessonId: item.lessonId,
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      meaningVi: item.meaningVi,
      displayText: `${item.hanzi} · ${item.pinyin}`,
      wordType: item.wordType,
      aliasesVi: lookup.viAccentedKeys,
      aliasesNoTone: lookup.viNoToneKeys,
      viAccentedKeys: lookup.viAccentedKeys,
      viNoToneKeys: lookup.viNoToneKeys,
      zhKeys: lookup.zhKeys,
      pinyinKeys: lookup.pinyinKeys,
      lookupKeys: lookup.lookupKeys,
      normalizationVersion: 2,
      lessonStatus,
      sortOrder: item.sortOrder,
      examples: item.examples,
      imageSource: noneImage(item.meaningVi),
      audioSource: browserTts(item.hanzi),
    },
    FieldValue,
  )
}

function toSentencePatternDocument(item, FieldValue) {
  return addTimestamps(
    {
      id: item.id,
      lessonId: item.lessonId,
      patternHanzi: item.patternHanzi,
      patternPinyin: item.patternPinyin,
      meaningVi: item.meaningVi,
      explanationVi: item.explanationVi,
      displayText: `${item.patternHanzi} · ${item.patternPinyin}`,
      sortOrder: item.sortOrder,
      examples: item.examples,
      audioSource: browserTts(item.exampleHanzi || item.patternHanzi),
    },
    FieldValue,
  )
}

function toDialogueDocument(item, FieldValue) {
  return addTimestamps(
    {
      id: item.id,
      lessonId: item.lessonId,
      speaker: item.speaker,
      speakerLabelVi: item.speakerLabelVi,
      lineHanzi: item.lineHanzi,
      linePinyin: item.linePinyin,
      lineDisplayText: `${item.speaker}: ${item.lineHanzi}`,
      lineMeaningVi: item.lineMeaningVi,
      sortOrder: item.sortOrder,
      audioSource: browserTts(item.lineHanzi),
    },
    FieldValue,
  )
}

function toPracticeQuestionDocument(item, FieldValue) {
  return addTimestamps(
    {
      id: item.id,
      lessonId: item.lessonId,
      type: item.type,
      skillType: item.skillType,
      usage: item.usage,
      promptVi: item.promptVi,
      promptHanzi: item.promptHanzi,
      promptPinyin: item.promptPinyin,
      promptDisplayText: item.promptHanzi ? `${item.promptHanzi} · ${item.promptPinyin || ''}`.trim() : item.promptVi,
      options: item.options,
      correctAnswer: item.correctAnswer,
      explanationVi: item.explanationVi,
      sortOrder: item.sortOrder,
      imageSource: item.imageSource,
      audioSource: item.audioSource,
    },
    FieldValue,
  )
}

function buildLessonDocuments(lesson, FieldValue) {
  const {
    vocabularies,
    sentencePatterns,
    dialogues,
    practiceQuestions,
    ...lessonDocument
  } = lesson

  return {
    lessonDocument: addTimestamps(lessonDocument, FieldValue),
    vocabularies: vocabularies.map((item) => (
      toVocabularyDocument(item, FieldValue, lessonDocument.status)
    )),
    sentencePatterns: sentencePatterns.map((item) => toSentencePatternDocument(item, FieldValue)),
    dialogues: dialogues.map((item) => toDialogueDocument(item, FieldValue)),
    practiceQuestions: practiceQuestions.map((item) => toPracticeQuestionDocument(item, FieldValue)),
  }
}

async function setDocs(collectionRef, docs) {
  for (const item of docs) {
    await collectionRef.doc(item.id).set(item, { merge: true })
  }
}

async function writeBeginnerSeedContent(db, FieldValue) {
  for (const topic of beginnerSeedTopics) {
    await db.collection(COLLECTIONS.TOPICS).doc(topic.id).set(addTimestamps(topic, FieldValue), { merge: true })
  }

  for (const lesson of beginnerSeedLessons) {
    const lessonRef = db.collection(COLLECTIONS.LESSONS).doc(lesson.id)
    const documents = buildLessonDocuments(lesson, FieldValue)

    await lessonRef.set(documents.lessonDocument, { merge: true })
    await setDocs(lessonRef.collection(COLLECTIONS.VOCABULARIES), documents.vocabularies)
    await setDocs(lessonRef.collection(COLLECTIONS.SENTENCE_PATTERNS), documents.sentencePatterns)
    await setDocs(lessonRef.collection(COLLECTIONS.DIALOGUES), documents.dialogues)
    await setDocs(lessonRef.collection(COLLECTIONS.PRACTICE_QUESTIONS), documents.practiceQuestions)
  }
}

function hasDryRunFlag(args = process.argv.slice(2)) {
  return args.includes('--dry-run') || args.includes('--dry') || args.includes('--check')
}

function hasWriteFlag(args = process.argv.slice(2)) {
  return args.includes('--write') || args.includes('--force-write')
}

function hasDryRunEnv(env = process.env) {
  return ['1', 'true', 'yes'].includes(String(env.SEED_DRY_RUN || '').toLowerCase())
}

export function shouldDryRunFromCli(args = process.argv.slice(2), env = process.env) {
  if (hasDryRunFlag(args) || hasDryRunEnv(env)) return true
  return !hasWriteFlag(args)
}

export async function seedBeginnerLearningContent({ dryRun = true } = {}) {
  const summary = validateBeginnerSeedContent()

  if (dryRun) {
    console.log('Dry run completed. No Firestore writes were performed.')
    console.log(`Topics validated: ${summary.topics}`)
    console.log(`Lessons validated: ${summary.lessons}`)
    console.log(`Vocabularies validated: ${summary.vocabularies}`)
    console.log(`Sentence patterns validated: ${summary.sentencePatterns}`)
    console.log(`Dialogues validated: ${summary.dialogues}`)
    console.log(`Practice questions validated: ${summary.practiceQuestions}`)
    console.log('Run `npm run seed:beginner-learning:write` to write these stable seed IDs to Firestore.')
    return summary
  }

  const { db, FieldValue } = initializeFirebaseAdmin()
  await writeBeginnerSeedContent(db, FieldValue)

  console.log('Beginner learning content seed completed.')
  console.log(`Topics written: ${summary.topics}`)
  console.log(`Lessons written: ${summary.lessons}`)
  console.log(`Vocabularies written: ${summary.vocabularies}`)
  console.log(`Sentence patterns written: ${summary.sentencePatterns}`)
  console.log(`Dialogues written: ${summary.dialogues}`)
  console.log(`Practice questions written: ${summary.practiceQuestions}`)

  return summary
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedBeginnerLearningContent({ dryRun: shouldDryRunFromCli() }).catch(handleSeedScriptError)
}
