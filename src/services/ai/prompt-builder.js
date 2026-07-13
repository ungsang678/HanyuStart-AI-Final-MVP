// LEGACY Gemini prompt utilities. Hanyu Panda Phase 6A main flow must not import this file.
// ai-usage-service still imports action constants for admin analytics compatibility.
export const AI_TUTOR_ACTIONS = {
  EXPLAIN_VOCABULARY: 'explain_vocabulary',
  EXPLAIN_PATTERN: 'explain_pattern',
  CREATE_SHORT_DIALOGUE: 'create_short_dialogue',
  CORRECT_SIMPLE_SENTENCE: 'correct_simple_sentence',
  EXPLAIN_QUIZ_ANSWER: 'explain_quiz_answer',
  SUGGEST_REVIEW_PLAN: 'suggest_review_plan',
  GENERAL_LEARNING_HELP: 'general_learning_help',
}

export const AI_RESPONSE_TYPES = {
  VOCAB_EXPLANATION: 'vocab_explanation',
  PATTERN_EXPLANATION: 'pattern_explanation',
  DIALOGUE: 'dialogue',
  CORRECTION: 'correction',
  QUIZ_EXPLANATION: 'quiz_explanation',
  REVIEW_PLAN: 'review_plan',
  GENERAL_HELP: 'general_help',
  FALLBACK: 'fallback',
}

export const AI_TUTOR_ACTION_OPTIONS = [
  {
    id: AI_TUTOR_ACTIONS.EXPLAIN_VOCABULARY,
    label: 'Giải thích từ vựng',
    suggestion: 'Giải thích từ 你好',
  },
  {
    id: AI_TUTOR_ACTIONS.EXPLAIN_PATTERN,
    label: 'Giải thích mẫu câu',
    suggestion: 'Giải thích mẫu câu 我叫 + tên',
  },
  {
    id: AI_TUTOR_ACTIONS.CREATE_SHORT_DIALOGUE,
    label: 'Tạo hội thoại',
    suggestion: 'Tạo hội thoại 4 câu chào hỏi',
  },
  {
    id: AI_TUTOR_ACTIONS.CORRECT_SIMPLE_SENTENCE,
    label: 'Sửa câu',
    suggestion: 'Sửa câu 我叫小明',
  },
  {
    id: AI_TUTOR_ACTIONS.EXPLAIN_QUIZ_ANSWER,
    label: 'Giải thích đáp án',
    suggestion: 'Giải thích đáp án quiz gần đây',
  },
  {
    id: AI_TUTOR_ACTIONS.SUGGEST_REVIEW_PLAN,
    label: 'Gợi ý ôn tập',
    suggestion: 'Gợi ý ôn tập 10 phút',
  },
]

const ACTION_KEYWORDS = [
  {
    action: AI_TUTOR_ACTIONS.CREATE_SHORT_DIALOGUE,
    keywords: ['hội thoại', 'dialogue', 'đoạn thoại', '4 câu'],
  },
  {
    action: AI_TUTOR_ACTIONS.CORRECT_SIMPLE_SENTENCE,
    keywords: ['sửa câu', 'đúng không', 'correct', 'sai ở đâu'],
  },
  {
    action: AI_TUTOR_ACTIONS.EXPLAIN_QUIZ_ANSWER,
    keywords: ['quiz', 'đáp án', 'vì sao sai', 'giải thích đáp án'],
  },
  {
    action: AI_TUTOR_ACTIONS.SUGGEST_REVIEW_PLAN,
    keywords: ['ôn tập', 'kế hoạch', 'review', '10 phút'],
  },
  {
    action: AI_TUTOR_ACTIONS.EXPLAIN_PATTERN,
    keywords: ['mẫu câu', 'ngữ pháp', 'pattern', 'cấu trúc'],
  },
  {
    action: AI_TUTOR_ACTIONS.EXPLAIN_VOCABULARY,
    keywords: ['từ', 'từ vựng', 'nghĩa', 'pinyin'],
  },
]

const ACTION_RESPONSE_TYPE = {
  [AI_TUTOR_ACTIONS.EXPLAIN_VOCABULARY]: AI_RESPONSE_TYPES.VOCAB_EXPLANATION,
  [AI_TUTOR_ACTIONS.EXPLAIN_PATTERN]: AI_RESPONSE_TYPES.PATTERN_EXPLANATION,
  [AI_TUTOR_ACTIONS.CREATE_SHORT_DIALOGUE]: AI_RESPONSE_TYPES.DIALOGUE,
  [AI_TUTOR_ACTIONS.CORRECT_SIMPLE_SENTENCE]: AI_RESPONSE_TYPES.CORRECTION,
  [AI_TUTOR_ACTIONS.EXPLAIN_QUIZ_ANSWER]: AI_RESPONSE_TYPES.QUIZ_EXPLANATION,
  [AI_TUTOR_ACTIONS.SUGGEST_REVIEW_PLAN]: AI_RESPONSE_TYPES.REVIEW_PLAN,
  [AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP]: AI_RESPONSE_TYPES.GENERAL_HELP,
}

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/u
const LATIN_OR_VI_RE = /[A-Za-z\u00C0-\u1EF9]/u
const MARKDOWN_RE = /(```|`|\*\*|__|^#{1,6}\s|^\s*[-*]\s+)/m

function toCleanString(value, maxLength = 1200) {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

export function sanitizeUserInput(message) {
  return String(message || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1000)
}

export function sanitizeAiText(value, maxLength = 1200) {
  return toCleanString(value, maxLength)
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .replace(/`/g, '')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function sanitizeHanziText(value) {
  return toCleanString(value, 240)
    .replace(/[^\u3400-\u9fff\uf900-\ufaff，。！？、：；「」『』（）《》0-9\s]/gu, '')
    .replace(/\s+/g, '')
    .trim()
}

export function hasChineseCharacters(value) {
  return CJK_RE.test(String(value || ''))
}

export function containsVietnameseInHanzi(value) {
  return LATIN_OR_VI_RE.test(String(value || ''))
}

export function stripJsonFence(value) {
  const text = toCleanString(value, 12000)
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return (fencedMatch?.[1] || text).trim()
}

export function detectAiActionFromMessage(message) {
  const normalizedMessage = sanitizeUserInput(message).toLowerCase()
  const match = ACTION_KEYWORDS.find((entry) => (
    entry.keywords.some((keyword) => normalizedMessage.includes(keyword))
  ))

  return match?.action || AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP
}

export function getResponseTypeForAction(action) {
  return ACTION_RESPONSE_TYPE[action] || AI_RESPONSE_TYPES.GENERAL_HELP
}

export function buildLessonContext(lessonData) {
  if (!lessonData) return 'Chưa có bài học hiện tại.'

  const lesson = lessonData.lesson || lessonData
  const vocabulary = Array.isArray(lessonData.vocabularies)
    ? lessonData.vocabularies.slice(0, 8).map((item) => `${item.hanzi || ''} (${item.pinyin || ''}): ${item.meaningVi || ''}`)
    : []
  const patterns = Array.isArray(lessonData.sentencePatterns)
    ? lessonData.sentencePatterns.slice(0, 5).map((item) => `${item.patternHanzi || ''}: ${item.meaningVi || item.explanationVi || ''}`)
    : []

  return [
    `Bài học: ${lesson.titleVi || lesson.titleHanzi || lesson.id || 'không rõ'}`,
    lesson.titleHanzi ? `Tên tiếng Trung: ${lesson.titleHanzi}` : '',
    vocabulary.length ? `Từ vựng: ${vocabulary.join('; ')}` : '',
    patterns.length ? `Mẫu câu: ${patterns.join('; ')}` : '',
  ].filter(Boolean).join('\n')
}

export function buildProgressContext(progressData) {
  if (!Array.isArray(progressData) || progressData.length === 0) {
    return 'Người học chưa có tiến độ được ghi nhận.'
  }

  return progressData.slice(0, 6).map((item) => (
    `${item.lessonTitle || item.lessonId}: ${item.progressPercent || item.completionPercent || 0}% hoàn thành, điểm tốt nhất ${item.bestScore || 0}%`
  )).join('\n')
}

export function buildQuizContext(quizData) {
  if (!Array.isArray(quizData) || quizData.length === 0) {
    return 'Chưa có lượt làm quiz gần đây.'
  }

  return quizData.slice(0, 3).map((item) => (
    `${item.lessonTitle || item.lessonId}: ${item.score || 0}% (${item.correctCount || 0}/${item.totalQuestions || 0})`
  )).join('\n')
}

function normalizeItem(item = {}) {
  const hanzi = sanitizeHanziText(item.hanzi || item.patternHanzi)
  return {
    hanzi,
    pinyin: sanitizeAiText(item.pinyin, 180),
    meaningVi: sanitizeAiText(item.meaningVi, 300),
    noteVi: sanitizeAiText(item.noteVi || item.explanationVi, 500),
  }
}

function normalizeDialogueLine(line = {}, index = 0) {
  return {
    speaker: sanitizeAiText(line.speaker || (index % 2 === 0 ? 'A' : 'B'), 12),
    hanzi: sanitizeHanziText(line.hanzi || line.lineHanzi),
    pinyin: sanitizeAiText(line.pinyin || line.linePinyin, 180),
    meaningVi: sanitizeAiText(line.meaningVi || line.lineMeaningVi, 300),
  }
}

function normalizeStep(step = {}) {
  return {
    titleVi: sanitizeAiText(step.titleVi || step.title, 160),
    detailVi: sanitizeAiText(step.detailVi || step.detail || step.descriptionVi, 500),
  }
}

function createFallbackAnswer(reason = '') {
  return {
    type: AI_RESPONSE_TYPES.FALLBACK,
    title: 'AI Tutor chưa trả lời đúng định dạng',
    summaryVi: reason || 'Vui lòng thử lại với câu hỏi ngắn hơn hoặc chọn một gợi ý có sẵn.',
    items: [],
    dialogue: [],
    correction: null,
    steps: [],
    tips: ['Bạn có thể hỏi về một từ, một mẫu câu hoặc một câu tiếng Trung cụ thể.'],
    followUpQuestionVi: '',
  }
}

export function validateStructuredAiAnswer(answer = {}, expectedAction = AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP) {
  const errors = []
  const expectedType = getResponseTypeForAction(expectedAction)
  const rawType = sanitizeAiText(answer.type, 80)
  const type = Object.values(AI_RESPONSE_TYPES).includes(rawType) ? rawType : expectedType

  if (rawType && rawType !== expectedType && expectedAction !== AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP) {
    errors.push(`Unexpected response type: ${rawType}.`)
  }

  const normalized = {
    type,
    title: sanitizeAiText(answer.title || 'AI Tutor', 120),
    summaryVi: sanitizeAiText(answer.summaryVi || answer.summary || '', 800),
    items: Array.isArray(answer.items) ? answer.items.slice(0, 6).map(normalizeItem) : [],
    dialogue: Array.isArray(answer.dialogue) ? answer.dialogue.slice(0, 4).map(normalizeDialogueLine) : [],
    correction: answer.correction ? {
      originalHanzi: sanitizeHanziText(answer.correction.originalHanzi),
      correctedHanzi: sanitizeHanziText(answer.correction.correctedHanzi),
      pinyin: sanitizeAiText(answer.correction.pinyin, 180),
      explanationVi: sanitizeAiText(answer.correction.explanationVi, 600),
    } : null,
    steps: Array.isArray(answer.steps) ? answer.steps.slice(0, 6).map(normalizeStep) : [],
    tips: Array.isArray(answer.tips) ? answer.tips.slice(0, 5).map((tip) => sanitizeAiText(tip, 220)).filter(Boolean) : [],
    followUpQuestionVi: sanitizeAiText(answer.followUpQuestionVi, 220),
  }

  const rawHanziValues = [
    ...(Array.isArray(answer.items) ? answer.items.flatMap((item) => [item.hanzi, item.patternHanzi]) : []),
    ...(Array.isArray(answer.dialogue) ? answer.dialogue.flatMap((line) => [line.hanzi, line.lineHanzi]) : []),
    answer.correction?.originalHanzi,
    answer.correction?.correctedHanzi,
  ].filter(Boolean)

  if (rawHanziValues.some(containsVietnameseInHanzi)) {
    errors.push('Hanzi fields contain non-Chinese text.')
  }

  const normalizedHanziValues = [
    ...normalized.items.map((item) => item.hanzi),
    ...normalized.dialogue.map((line) => line.hanzi),
    normalized.correction?.originalHanzi,
    normalized.correction?.correctedHanzi,
  ].filter(Boolean)

  if (normalizedHanziValues.some((value) => value && !hasChineseCharacters(value))) {
    errors.push('Hanzi fields do not contain Chinese characters.')
  }

  if (MARKDOWN_RE.test(answer.summaryVi || answer.summary || '') || MARKDOWN_RE.test(answer.title || '')) {
    errors.push('Markdown was found in structured text.')
  }

  return {
    valid: errors.length === 0,
    errors,
    answer: normalized,
  }
}

export function answerToPlainText(answer = {}) {
  return [
    answer.title,
    answer.summaryVi,
    ...(answer.items || []).map((item) => [item.hanzi, item.pinyin, item.meaningVi, item.noteVi].filter(Boolean).join(' - ')),
    ...(answer.dialogue || []).map((line) => [line.speaker, line.hanzi, line.pinyin, line.meaningVi].filter(Boolean).join(' ')),
    answer.correction
      ? [
        answer.correction.originalHanzi,
        answer.correction.correctedHanzi,
        answer.correction.pinyin,
        answer.correction.explanationVi,
      ].filter(Boolean).join(' - ')
      : '',
    ...(answer.steps || []).map((step) => [step.titleVi, step.detailVi].filter(Boolean).join(': ')),
    ...(answer.tips || []),
    answer.followUpQuestionVi,
  ].filter(Boolean).join('\n')
}

export function parseStructuredAiAnswer(rawText, expectedAction = AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP) {
  try {
    const parsed = JSON.parse(stripJsonFence(rawText))
    const result = validateStructuredAiAnswer(parsed, expectedAction)

    if (!result.valid) {
      return {
        isStructured: false,
        errors: result.errors,
        answer: createFallbackAnswer('AI Tutor trả lời chưa đúng định dạng. Vui lòng thử lại.'),
        fallbackText: 'AI Tutor trả lời chưa đúng định dạng. Vui lòng thử lại.',
      }
    }

    return {
      isStructured: true,
      errors: [],
      answer: result.answer,
      fallbackText: answerToPlainText(result.answer),
    }
  } catch (error) {
    return {
      isStructured: false,
      errors: [error?.message || 'Invalid JSON response.'],
      answer: createFallbackAnswer('AI Tutor trả lời chưa đúng định dạng JSON. Vui lòng thử lại.'),
      fallbackText: 'AI Tutor trả lời chưa đúng định dạng JSON. Vui lòng thử lại.',
    }
  }
}

export function buildAiTutorPrompt({ action, message, context = {} }) {
  const safeMessage = sanitizeUserInput(message)
  const resolvedAction = Object.values(AI_TUTOR_ACTIONS).includes(action)
    ? action
    : AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP
  const responseType = getResponseTypeForAction(resolvedAction)

  return [
    'LEGACY PROMPT: Firebase AI Logic is disabled from the Hanyu Panda Phase 6A main flow.',
    'This helper remains only for compatibility with old admin/source checks.',
    'BẮT BUỘC chỉ trả về JSON hợp lệ. Không Markdown, không giải thích ngoài JSON.',
    `action: ${resolvedAction}`,
    `type: ${responseType}`,
    `lessonContext: ${context.lessonContext || 'Không có.'}`,
    `progressContext: ${context.progressContext || 'Không có.'}`,
    `quizContext: ${context.quizContext || 'Không có.'}`,
    `message: ${safeMessage}`,
  ].join('\n')
}
