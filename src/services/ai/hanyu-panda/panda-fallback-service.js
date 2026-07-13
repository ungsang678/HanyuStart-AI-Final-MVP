import { createPandaAnswer } from './panda-answer-normalizer.js'
import { isChineseLearningIntent, PANDA_INTENTS } from './panda-intent-service.js'

const LEARNING_SUGGESTIONS = Object.freeze([
  'Giải thích từ 谢谢',
  'Dịch “Tôi tên là An”',
  'Tạo hội thoại chào hỏi',
  'Giải thích mẫu câu 我叫 + tên',
])

export function shouldLogKnowledgeGap({ intentResult, entities }) {
  if (!intentResult || !isChineseLearningIntent(intentResult.intent)) return false
  if (intentResult.intent === PANDA_INTENTS.OUT_OF_SCOPE) return false
  if (entities?.normalizedMessage?.length < 2) return false
  return true
}

export function buildOutOfScopeAnswer() {
  return createPandaAnswer({
    ok: false,
    type: 'fallback',
    source: 'fallback',
    intent: 'out_of_scope',
    confidence: 'high',
    title: 'Hanyu Panda tập trung vào học tiếng Trung',
    answer: 'Hanyu Panda chỉ hỗ trợ tra cứu, dịch câu ngắn và luyện tập theo bài. Hãy thử nhập một từ, cụm từ hoặc câu tiếng Trung ngắn.',
    tips: LEARNING_SUGGESTIONS,
    fallbackUsed: true,
  })
}

function buildInScopeFallback({ intentResult, entities }) {
  const intent = intentResult?.intent

  if (intent === PANDA_INTENTS.BASIC_TRANSLATION) {
    return createPandaAnswer({
      ok: false,
      type: 'translation',
      source: 'fallback',
      intent: 'basic_translation',
      confidence: 'low',
      title: 'Gợi ý dịch từ Hanyu Panda',
      answer: 'Mình chưa dịch chắc chắn được câu này trong bộ mẫu hiện tại. Bạn thử gửi câu thật ngắn, ví dụ: “Tôi thích tiếng Trung” hay “Tôi tên là An” nhé.',
      tips: LEARNING_SUGGESTIONS,
      fallbackUsed: true,
    })
  }

  const intentHints = {
    [PANDA_INTENTS.VOCABULARY_LOOKUP]: 'Mình chưa có từ này trong dữ liệu. Hãy thử hỏi một từ khác, ví dụ: “Giải thích từ 谢谢” hay “Tra từ 谢谢”.',
    [PANDA_INTENTS.HANZI_LOOKUP]: 'Mình chưa có chữ Hán này. Hãy thử một chữ cụ thể, ví dụ: “Chữ 谢 đọc là gì?”.',
    [PANDA_INTENTS.GRAMMAR_EXPLANATION]: 'Mình chưa rõ mẫu câu. Hãy nêu rõ mẫu câu, ví dụ: “Giải thích mẫu câu 我叫 + tên”.',
    [PANDA_INTENTS.DIALOGUE_GENERATION]: 'Mình chưa tạo được hội thoại. Hãy chọn chủ đề, ví dụ: “Tạo hội thoại chào hỏi 4 câu”.',
    [PANDA_INTENTS.REVIEW_SUGGESTION]: 'Mình có thể gợi ý ôn tập nếu hỏi: “Hôm nay tôi nên ôn gì?”.',
  }

  const hint = intentHints[intent]
    || 'Mình có thể giúp với một câu ngắn, một từ hoặc một mẫu câu cụ thể.'

  return createPandaAnswer({
    ok: false,
    type: 'fallback',
    source: 'fallback',
    intent: intent || 'unknown',
    confidence: 'low',
    title: 'Hanyu Panda chưa có đủ dữ liệu nội bộ',
    answer: `${hint}\n\nMình có thể giúp với:\n- Giải thích từ 谢谢\n- Dịch “Tôi tên là An”\n- Tạo hội thoại chào hỏi\n- Giải thích mẫu câu 我叫 + tên`,
    tips: LEARNING_SUGGESTIONS,
    fallbackUsed: true,
    shouldLogGap: shouldLogKnowledgeGap({ intentResult, entities }),
    gapReason: `unanswered:${intent || 'unknown'}`,
    data: { originalMessage: entities?.rawMessage || '' },
  })
}

export function buildSafeFallbackAnswer({ message, intentResult, entities }) {
  if (intentResult?.intent === PANDA_INTENTS.OUT_OF_SCOPE) return buildOutOfScopeAnswer()
  return buildInScopeFallback({ intentResult, entities })
}
