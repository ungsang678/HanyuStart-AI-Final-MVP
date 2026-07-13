import { createPandaAnswer } from './panda-answer-normalizer.js'
import { findGrammarPatternsByText, normalizePandaText } from './knowledge/panda-knowledge-index.js'
import { getCuratedGrammar } from './knowledge/panda-grammar-curated.js'

function buildCuratedCards(pattern) {
  const cards = [
    { label: 'Mẫu câu', value: pattern.structure || pattern.pattern || '' },
    { label: 'Ý nghĩa', value: pattern.meaningVi || '' },
    { label: 'Giải thích', value: pattern.explanationVi || '' },
  ]
  if (pattern.usageNotesVi?.length) {
    cards.push({ label: 'Cách dùng', value: pattern.usageNotesVi.join('\n') })
  }
  if (pattern.commonMistakesVi?.length) {
    cards.push({ label: 'Lỗi thường gặp', value: pattern.commonMistakesVi.join('\n') })
  }
  return cards
}

function buildCuratedExplanation(pattern) {
  const parts = [pattern.explanationVi]
  if (pattern.usageNotesVi?.length) {
    parts.push('\n📌 Cách dùng:')
    parts.push(pattern.usageNotesVi.map((n) => `â€¢ ${n}`).join('\n'))
  }
  if (pattern.commonMistakesVi?.length) {
    parts.push('\n⚠️ Lỗi thường gặp:')
    parts.push(pattern.commonMistakesVi.map((m) => `â€¢ ${m}`).join('\n'))
  }
  return parts.join('\n')
}

export function buildGrammarAnswer(pattern) {
  if (!pattern) return null

  const isCurated = pattern.isCurated
  const title = isCurated
    ? `Mẫu ngữ pháp: ${pattern.titleVi || ''}`
    : (pattern.titleVi || '')

  return createPandaAnswer({
    ok: true,
    type: 'grammar',
    intent: 'grammar_explanation',
    source: isCurated ? 'dataset' : 'dataset',
    confidence: 'high',
    title,
    intro: `${pattern.structure || pattern.pattern}: ${pattern.meaningVi}`,
    answer: isCurated ? buildCuratedExplanation(pattern) : pattern.explanationVi,
    cards: isCurated ? buildCuratedCards(pattern) : [
      { label: 'Mẫu câu', value: pattern.pattern },
      { label: 'Ý nghĩa', value: pattern.meaningVi },
      { label: 'Giải thích', value: pattern.explanationVi },
    ],
    examples: pattern.examples || [],
    tips: ['Hãy tự thay chủ ngữ hoặc tân ngữ trong ví dụ để luyện thêm câu mới.'],
    relatedActions: [
      `Tạo ví dụ với mẫu ${pattern.pattern || pattern.structure}`,
      `Tạo hội thoại có mẫu ${pattern.pattern || pattern.structure}`,
    ],
    data: { grammarPattern: pattern },
  })
}

export function answerGrammarExplanation({ message, entities }) {
  const searchText = [message, entities.primaryChineseTerm, entities.quotedText, entities.vietnameseText]
    .filter(Boolean)
    .join(' ')

  const normalizedSearch = normalizePandaText(searchText)
  const exactWoXiang = getCuratedGrammar().find((pattern) => pattern.id === 'curated-grammar-wo-xiang-verb')
  if (exactWoXiang && (searchText.includes('我想') || normalizedSearch.includes('wo xiang') || normalizedSearch.includes('toi muon'))) {
    return buildGrammarAnswer({ ...exactWoXiang, isCurated: true })
  }

  const matches = findGrammarPatternsByText(searchText)
  if (!matches.length) {
    // Unknown grammar â€” return a clean knowledge gap answer.
    return createPandaAnswer({
      ok: false,
      type: 'grammar',
      intent: 'grammar_explanation',
      source: 'fallback',
      confidence: 'low',
      title: 'Mẫu ngữ pháp chưa có trong dữ liệu',
      answer: 'Panda chưa có mẫu ngữ pháp này trong dữ liệu đã duyệt. Mình đã ghi nhận để bổ sung.',
      tips: ['Hãy thử hỏi một mẫu câu khác, ví dụ: "Giải thích mẫu câu 我叫 + tên".'],
      fallbackUsed: true,
      shouldLogGap: true,
      gapReason: 'unknown_grammar',
      data: { originalMessage: message || '' },
    })
  }
  return buildGrammarAnswer(matches[0])
}
