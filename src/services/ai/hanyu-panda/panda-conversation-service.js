import { createPandaAnswer } from './panda-answer-normalizer.js'
import { normalizePandaText } from './knowledge/panda-knowledge-index.js'

const LEARNING_TIPS = Object.freeze([
  'Thử hỏi: Giải thích từ 你好',
  'Thử hỏi: Dịch “Tôi tên là An”',
  'Thử hỏi: Tạo hội thoại chào hỏi',
])

function buildConversationAnswer({ title, intro, answer, tips = [] }) {
  return createPandaAnswer({
    ok: true,
    type: 'conversation',
    intent: 'small_talk',
    source: 'template',
    confidence: 'high',
    title,
    intro,
    answer,
    tips,
    data: { conversation: true },
  })
}

function isGreeting(normalized) {
  return /^(hi|hello|hey|chao|chao ban|xin chao|hey panda|chao panda|panda oi)\b/.test(normalized)
}

function isIdentity(normalized) {
  return /(ban la ai|panda la ai|minh la ai)/.test(normalized)
}

function isCapability(normalized) {
  return /(ban giup duoc gi|ban lam duoc gi|ban co the giup gi|ban co the lam gi|ban ho tro gi|ban lam duoc nhung gi)/.test(normalized)
}

function isLearningHelp(normalized) {
  return /(huong dan minh hoc|hoc nhu nao|bat dau tu dau|cach hoc|lam quen voi ban|ban giup minh nhu nao|ban chi minh hoc)/.test(normalized)
}

export function answerSmallTalk({ message, entities } = {}) {
  const normalized = normalizePandaText(message || '')

  if (isIdentity(normalized)) {
    return buildConversationAnswer({
      title: 'Hanyu Panda là ai?',
      intro: 'Mình là Hanyu Panda 🐼',
      answer: 'Mình là Hanyu Panda, trợ giảng tiếng Trung nội bộ của HanyuStart AI. Mình giúp bạn học từ vựng, dịch câu ngắn, giải thích mẫu câu và luyện hội thoại mỗi ngày.',
      tips: LEARNING_TIPS,
    })
  }

  if (isCapability(normalized)) {
    return buildConversationAnswer({
      title: 'Hanyu Panda giúp được gì?',
      intro: 'Mình có thể hỗ trợ bạn học tiếng Trung theo nhiều cách.',
      answer: 'Mình có thể giúp bạn tra từ, dịch câu ngắn, giải thích mẫu câu, tạo hội thoại và gợi ý ôn tập.',
      tips: LEARNING_TIPS,
    })
  }

  if (isLearningHelp(normalized)) {
    return buildConversationAnswer({
      title: 'Gợi ý bắt đầu học tiếng Trung',
      intro: 'Học đều đặn mỗi ngày sẽ hiệu quả hơn học dồn.',
      answer: 'Bạn có thể bắt đầu với 3 bước nhỏ:',
      steps: [
        { titleVi: '1. Học chào hỏi', detailVi: 'Nắm vững 你好, 谢谢, 再见 và cách giới thiệu tên với 我叫 + tên.' },
        { titleVi: '2. Tập dịch câu ngắn', detailVi: 'Thử nhờ mình dịch các câu beginner như “Tôi thích tiếng Trung”.' },
        { titleVi: '3. Luyện hội thoại', detailVi: 'Nhờ mình tạo đoạn hội thoại theo chủ đề quen thuộc để phản xạ.' },
      ],
      tips: LEARNING_TIPS,
    })
  }

  // Default greeting / friendly hello.
  return buildConversationAnswer({
    title: 'Chào bạn',
    intro: 'Chào bạn, mình là Hanyu Panda 🐼',
    answer: 'Mình sẵn sàng giúp bạn học tiếng Trung hôm nay. Bạn có thể tra từ vựng, dịch câu ngắn, nhờ giải thích mẫu câu hoặc tạo hội thoại luyện tập.',
    tips: LEARNING_TIPS,
  })
}
