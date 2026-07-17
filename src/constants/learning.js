export const LEARNING_STATUSES = {
  PUBLISHED: 'published',
  DRAFT: 'draft',
  ARCHIVED: 'archived',
}

export const LEARNING_LEVELS = {
  BEGINNER: 'beginner',
}

export const QUESTION_TYPES = {
  MULTIPLE_CHOICE: 'multiple_choice',
  FILL_BLANK: 'fill_blank',
  SENTENCE_ORDER: 'sentence_order',
  LISTENING_CHOICE: 'listening_choice',
}

export const QUESTION_SKILL_TYPES = {
  VOCABULARY: 'vocabulary',
  PATTERN: 'pattern',
  DIALOGUE: 'dialogue',
  LISTENING: 'listening',
  READING: 'reading',
}

export const QUESTION_USAGE = {
  PRACTICE: 'practice',
  QUIZ: 'quiz',
}

// Nhãn hiển thị chỉ dùng cho UI. Các khóa lưu Firestore giữ nguyên để
// không tạo migration và không làm thay đổi contract của learner runtime.
export const QUESTION_TYPE_LABELS = {
  [QUESTION_TYPES.MULTIPLE_CHOICE]: 'Trắc nghiệm',
  [QUESTION_TYPES.FILL_BLANK]: 'Điền vào chỗ trống',
  [QUESTION_TYPES.SENTENCE_ORDER]: 'Sắp xếp câu',
  [QUESTION_TYPES.LISTENING_CHOICE]: 'Nghe và chọn đáp án',
}

export const QUESTION_SKILL_TYPE_LABELS = {
  [QUESTION_SKILL_TYPES.VOCABULARY]: 'Từ vựng',
  [QUESTION_SKILL_TYPES.PATTERN]: 'Mẫu câu',
  [QUESTION_SKILL_TYPES.DIALOGUE]: 'Hội thoại',
  [QUESTION_SKILL_TYPES.LISTENING]: 'Nghe',
  [QUESTION_SKILL_TYPES.READING]: 'Đọc',
}

export const QUESTION_USAGE_LABELS = {
  [QUESTION_USAGE.PRACTICE]: 'Luyện tập',
  [QUESTION_USAGE.QUIZ]: 'Quiz',
}

export const QUESTION_TYPE_OPTIONS = Object.values(QUESTION_TYPES).map((value) => ({
  value,
  label: QUESTION_TYPE_LABELS[value],
}))

export const QUESTION_SKILL_TYPE_OPTIONS = Object.values(QUESTION_SKILL_TYPES).map((value) => ({
  value,
  label: QUESTION_SKILL_TYPE_LABELS[value],
}))

export const QUESTION_USAGE_OPTIONS = Object.values(QUESTION_USAGE).map((value) => ({
  value,
  label: QUESTION_USAGE_LABELS[value],
}))
