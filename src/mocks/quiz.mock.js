export const quizByLessonId = {
  'lesson-greetings-basic': {
    id: 'quiz-greetings-basic',
    lessonId: 'lesson-greetings-basic',
    title: 'Quiz: Chào hỏi cơ bản',
    timeLimitMinutes: 8,
    questions: [
      {
        id: 'quiz-greet-001',
        promptVi: '谢谢 [xièxie] nghĩa là gì?',
        promptHanzi: '谢谢',
        options: ['Cảm ơn', 'Xin chào', 'Tạm biệt', 'Không sao'],
        correctAnswer: 'Cảm ơn',
        explanationVi: '谢谢 [xièxie] nghĩa là cảm ơn.',
      },
      {
        id: 'quiz-greet-002',
        promptVi: 'Chọn pinyin đúng cho “你好”.',
        promptHanzi: '你好',
        options: ['nǐ hǎo', 'zài jiàn', 'xièxie', 'wǒ jiào'],
        correctAnswer: 'nǐ hǎo',
        explanationVi: '你好 đọc là nǐ hǎo.',
      },
      {
        id: 'quiz-greet-003',
        promptVi: 'Mẫu nào dùng để giới thiệu tên?',
        promptHanzi: '',
        options: ['我叫 + tên', '谢谢你', '再见', '你好吗'],
        correctAnswer: '我叫 + tên',
        explanationVi: '我叫 + tên nghĩa là “Tôi tên là...”.',
      },
      {
        id: 'quiz-greet-004',
        promptVi: '“再见” phù hợp trong tình huống nào?',
        promptHanzi: '再见',
        options: ['Khi tạm biệt', 'Khi gọi món', 'Khi hỏi giá', 'Khi hỏi đường'],
        correctAnswer: 'Khi tạm biệt',
        explanationVi: '再见 dùng khi chào tạm biệt.',
      },
      {
        id: 'quiz-greet-005',
        promptVi: 'Chọn nghĩa của “很高兴认识你”.',
        promptHanzi: '很高兴认识你',
        options: ['Rất vui được biết bạn', 'Bạn khỏe không', 'Tôi muốn học', 'Đây là sách'],
        correctAnswer: 'Rất vui được biết bạn',
        explanationVi: 'Đây là câu lịch sự khi làm quen.',
      },
      {
        id: 'quiz-greet-006',
        promptVi: 'Câu nào hỏi “Bạn khỏe không?”',
        promptHanzi: '',
        options: ['你好吗？', '我叫小明。', '谢谢你。', '老师，再见。'],
        correctAnswer: '你好吗？',
        explanationVi: '你好吗？ là câu hỏi thăm sức khỏe cơ bản.',
      },
    ],
  },
}

export const quizAttempts = [
  {
    id: 'mock-attempt-001',
    lessonId: 'lesson-greetings-basic',
    quizId: 'quiz-greetings-basic',
    score: 86,
    correctCount: 5,
    incorrectCount: 1,
    totalQuestions: 6,
    completedAt: '2026-07-05',
    answers: [
      { questionId: 'quiz-greet-001', selectedAnswer: 'Cảm ơn', isCorrect: true },
      { questionId: 'quiz-greet-002', selectedAnswer: 'nǐ hǎo', isCorrect: true },
      { questionId: 'quiz-greet-003', selectedAnswer: '我叫 + tên', isCorrect: true },
      { questionId: 'quiz-greet-004', selectedAnswer: 'Khi tạm biệt', isCorrect: true },
      { questionId: 'quiz-greet-005', selectedAnswer: 'Bạn khỏe không', isCorrect: false },
      { questionId: 'quiz-greet-006', selectedAnswer: '你好吗？', isCorrect: true },
    ],
  },
]

export const resultSummary = {
  attemptId: 'mock-attempt-001',
  title: 'Bạn đã nắm chắc phần chào hỏi cơ bản.',
  recommendation: 'Ôn lại mẫu “很高兴认识你” và luyện thêm hội thoại ngắn.',
}

export function getQuizByLessonId(lessonId) {
  return quizByLessonId[lessonId] || quizByLessonId['lesson-greetings-basic']
}

export function getQuizAttemptById(attemptId) {
  return quizAttempts.find((attempt) => attempt.id === attemptId) || quizAttempts[0]
}
