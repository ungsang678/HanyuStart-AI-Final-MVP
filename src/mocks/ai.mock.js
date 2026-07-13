import { ASSETS } from '../constants/assets.js'

export const allowedActions = [
  {
    id: 'explain_vocabulary',
    title: 'Giải thích từ vựng',
    description: 'Làm rõ nghĩa, pinyin và ví dụ ngắn cho từ cơ bản.',
    icon: ASSETS.icons.ai.explainVocab,
  },
  {
    id: 'explain_pattern',
    title: 'Giải thích mẫu câu',
    description: 'Phân tích mẫu câu ngắn trong phạm vi người mới.',
    icon: ASSETS.icons.learning.grammar,
  },
  {
    id: 'create_short_dialogue',
    title: 'Tạo hội thoại ngắn',
    description: 'Gợi ý đoạn hội thoại đơn giản theo chủ đề đang học.',
    icon: ASSETS.icons.ai.createDialogue,
  },
  {
    id: 'correct_simple_sentence',
    title: 'Sửa câu đơn giản',
    description: 'Gợi ý sửa lỗi cơ bản, không thay thế giáo viên.',
    icon: ASSETS.icons.ai.correctSentence,
  },
  {
    id: 'explain_quiz_answer',
    title: 'Giải thích đáp án quiz',
    description: 'Tóm tắt vì sao đáp án đúng trong bài quiz.',
    icon: ASSETS.icons.quiz.result,
  },
  {
    id: 'suggest_review_plan',
    title: 'Gợi ý ôn tập',
    description: 'Đề xuất kế hoạch ôn lại ngắn theo tiến độ hiện tại.',
    icon: ASSETS.icons.ai.reviewPlan,
  },
]

export const sampleSuggestions = [
  'Giải thích từ “你好” cho người mới.',
  'Tạo hội thoại chào hỏi gồm 4 câu.',
  'Tôi viết “我叫小明”, câu này đúng không?',
  'Gợi ý ôn tập bài chào hỏi trong 10 phút.',
]

export const fallbackMessages = [
  'Nội dung AI Tutor được giới hạn trong tiếng Trung cơ bản cho người mới bắt đầu.',
]

export const mockChatMessages = [
  {
    id: 'ai-msg-001',
    sender: 'assistant',
    content: 'Chào học viên, hôm nay mình có thể giúp bạn ôn pinyin, từ vựng và mẫu câu ngắn.',
  },
]

export const usageSummary = {
  promptsToday: 4,
  reviewSuggestions: 2,
  scope: 'Tiếng Trung cơ bản',
}
