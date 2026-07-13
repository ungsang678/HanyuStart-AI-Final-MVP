import { ASSETS } from '../constants/assets.js'

export const landingFeatures = [
  {
    title: 'Pinyin & nghe phát âm mẫu',
    description: 'Bắt đầu với âm đầu, âm cuối và thanh điệu cơ bản.',
    icon: ASSETS.icons.learning.pinyin,
  },
  {
    title: 'Hanzi / chữ Hán cơ bản',
    description: 'Làm quen mặt chữ và ý nghĩa qua bộ chữ đầu tiên.',
    icon: ASSETS.icons.learning.hanzi,
  },
  {
    title: 'Từ vựng',
    description: 'Học từ theo chủ đề gần gũi với người mới.',
    icon: ASSETS.icons.learning.vocabulary,
  },
  {
    title: 'Ngữ pháp / mẫu câu',
    description: 'Nắm các cấu trúc câu ngắn để giao tiếp hằng ngày.',
    icon: ASSETS.icons.learning.grammar,
  },
  {
    title: 'Hội thoại',
    description: 'Luyện đoạn trao đổi ngắn trong ngữ cảnh rõ ràng.',
    icon: ASSETS.icons.learning.dialogue,
  },
  {
    title: 'Nghe cơ bản',
    description: 'Rèn nghe nhận diện từ và mẫu câu đơn giản.',
    icon: ASSETS.icons.learning.listening,
  },
  {
    title: 'Luyện tập / Quiz / Ôn tập',
    description: 'Củng cố kiến thức bằng bài tập ngắn sau mỗi bài.',
    icon: ASSETS.icons.quiz.start,
  },
  {
    title: 'Tiến độ học tập / AI Tutor hỗ trợ',
    description: 'Theo dõi tiến độ và nhận gợi ý ôn tập phù hợp.',
    icon: ASSETS.icons.ai.tutor,
  },
]

export const learningSteps = [
  'Bài học',
  'Pinyin / Hanzi',
  'Từ vựng',
  'Mẫu câu',
  'Hội thoại',
  'Luyện tập',
  'Quiz',
  'Tiến độ',
  'AI Tutor gợi ý',
]

export const lessonPreviews = [
  {
    id: 'lesson-greetings-basic',
    title: 'Chào hỏi cơ bản',
    hanzi: '打招呼',
    pinyin: 'dǎ zhāohu',
    meta: '12 từ vựng • 8 mẫu câu',
    summary: 'Làm quen lời chào, hỏi thăm và giới thiệu tên trong tình huống đầu tiên.',
    learnItems: ['Chào hỏi đơn giản', 'Giới thiệu tên', 'Hỏi thăm lịch sự'],
    icon: ASSETS.icons.learning.dialogue,
  },
  {
    id: 'lesson-numbers-1-10',
    title: 'Số đếm 1–10',
    hanzi: '数字 1–10',
    pinyin: 'shùzì yī dào shí',
    meta: '15 từ vựng • 10 mẫu câu',
    summary: 'Nhận diện số cơ bản và dùng số trong câu ngắn cho người mới.',
    learnItems: ['Số từ 1 đến 10', 'Đọc pinyin số đếm', 'Dùng số trong câu đơn giản'],
    icon: ASSETS.icons.learning.pinyin,
  },
  {
    id: 'lesson-family-members',
    title: 'Gia đình của tôi',
    hanzi: '我的家人',
    pinyin: 'wǒ de jiārén',
    meta: '18 từ vựng • 12 mẫu câu',
    summary: 'Gọi tên thành viên gia đình và giới thiệu gia đình ngắn gọn.',
    learnItems: ['Từ vựng gia đình', 'Mẫu câu giới thiệu', 'Hội thoại ngắn về gia đình'],
    icon: ASSETS.icons.learning.vocabulary,
  },
]

export const aiTutorBenefits = [
  'Giải thích từ vựng',
  'Giải thích mẫu câu',
  'Tạo hội thoại ngắn',
  'Sửa câu đơn giản',
  'Gợi ý ôn tập',
]
