import { ASSETS } from '../constants/assets.js'

export const practiceQuestions = [
  {
    id: 'practice-greet-choice',
    lessonId: 'lesson-greetings-basic',
    type: 'multiple_choice',
    skillType: 'vocabulary',
    promptVi: '“你好” nghĩa là gì?',
    promptHanzi: '你好',
    options: ['Xin chào', 'Tạm biệt', 'Cảm ơn', 'Xin lỗi'],
    correctAnswer: 'Xin chào',
    explanationVi: '你好 (nǐ hǎo) là cách chào cơ bản, nghĩa là “xin chào”.',
    imageSource: {
      type: 'static',
      staticPath: ASSETS.icons.practice.choice,
      fallbackPath: ASSETS.placeholders.image,
      alt: 'Minh họa câu hỏi chọn đáp án',
    },
  },
  {
    id: 'practice-greet-matching',
    lessonId: 'lesson-greetings-basic',
    type: 'matching',
    skillType: 'vocabulary',
    promptVi: 'Ghép từ tiếng Trung với nghĩa tiếng Việt.',
    options: [
      { left: '谢谢', choices: ['Cảm ơn', 'Tạm biệt', 'Bạn khỏe không'] },
      { left: '再见', choices: ['Xin chào', 'Tạm biệt', 'Tôi tên là'] },
    ],
    correctAnswer: {
      谢谢: 'Cảm ơn',
      再见: 'Tạm biệt',
    },
    explanationVi: '谢谢 là cảm ơn, 再见 là tạm biệt.',
  },
  {
    id: 'practice-greet-fill',
    lessonId: 'lesson-greetings-basic',
    type: 'fill_blank',
    skillType: 'sentence',
    promptVi: 'Điền từ còn thiếu: Tôi tên là Tiểu Minh.',
    promptHanzi: '我 ____ 小明。',
    options: [],
    correctAnswer: '叫',
    explanationVi: 'Mẫu “我叫 + tên” dùng để nói “Tôi tên là...”.',
  },
  {
    id: 'practice-greet-order',
    lessonId: 'lesson-greetings-basic',
    type: 'sentence_ordering',
    skillType: 'sentence',
    promptVi: 'Sắp xếp thành câu: Rất vui được biết bạn.',
    promptHanzi: '认识 / 很 / 你 / 高兴',
    options: ['很', '高兴', '认识', '你'],
    correctAnswer: ['很', '高兴', '认识', '你'],
    explanationVi: 'Câu đúng là 很高兴认识你。',
  },
  {
    id: 'practice-greet-listening',
    lessonId: 'lesson-greetings-basic',
    type: 'listening_choice',
    skillType: 'listening',
    promptVi: 'Nghe phát âm mẫu trong giao diện và chọn nghĩa phù hợp.',
    promptHanzi: '再见',
    options: ['Tạm biệt', 'Cảm ơn', 'Xin chào', 'Tôi khỏe'],
    correctAnswer: 'Tạm biệt',
    explanationVi: '再见 (zàijiàn) nghĩa là tạm biệt.',
    imageSource: {
      type: 'static',
      staticPath: ASSETS.icons.practice.listeningChoice,
      fallbackPath: ASSETS.placeholders.image,
      alt: 'Minh họa câu hỏi nghe',
    },
  },
]

export function getPracticeQuestionsByLessonId(lessonId) {
  return practiceQuestions.filter((question) => question.lessonId === lessonId)
}
