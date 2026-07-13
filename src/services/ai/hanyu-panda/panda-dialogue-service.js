import { createPandaAnswer } from './panda-answer-normalizer.js'
import { getDialogueTemplatesByTopic, findTopicByText } from './knowledge/panda-knowledge-index.js'
import { PANDA_INTERNAL_KNOWLEDGE } from './knowledge/panda-internal-knowledge.js'

const DEFAULT_DIALOGUE_TOPIC = 'greeting'
const MAX_DIALOGUE_LINES = 6

function getAvailableDialogueTopicsText() {
  const topicIds = new Set(PANDA_INTERNAL_KNOWLEDGE.dialogueTemplates.map((dialogue) => dialogue.topic))
  const titles = PANDA_INTERNAL_KNOWLEDGE.topics
    .filter((topic) => topicIds.has(topic.id))
    .map((topic) => topic.titleVi)
  return titles.join(', ')
}

export function buildDialogueAnswer(template, requestedLineCount = null) {
  if (!template) return null

  const limit = Math.max(2, Math.min(requestedLineCount || template.lines.length, MAX_DIALOGUE_LINES))
  const dialogue = template.lines.slice(0, limit)

  return createPandaAnswer({
    ok: true,
    type: 'dialogue',
    intent: 'dialogue_generation',
    source: 'template',
    confidence: 'high',
    title: template.titleVi,
    intro: `Mẫu hội thoại ${dialogue.length} câu cho người mới học.`,
    answer: 'Bạn có thể luyện từng dòng: đọc Hanzi, nhìn pinyin, rồi tự nói lại nghĩa tiếng Việt.',
    dialogue,
    tips: [
      'Hãy đổi tên nhân vật hoặc đồ vật để tạo hội thoại mới.',
      'Nên luyện đọc cả vai A và vai B để nhớ phản xạ giao tiếp.',
    ],
    data: { dialogueTemplate: template },
  })
}

export function answerDialogueGeneration({ message, entities }) {
  const topic = entities.topic || findTopicByText(message)?.id || DEFAULT_DIALOGUE_TOPIC
  const templates = getDialogueTemplatesByTopic(topic)

  if (!templates.length) {
    return createPandaAnswer({
      ok: false,
      type: 'fallback',
      intent: 'dialogue_generation',
      source: 'fallback',
      confidence: 'low',
      title: 'Chưa có mẫu hội thoại cho chủ đề này',
      answer: `Hiện Hanyu Panda có mẫu hội thoại tốt nhất cho: ${getAvailableDialogueTopicsText()}.`,
      tips: ['Bạn có thể hỏi: “Tạo hội thoại chào hỏi 4 câu” hoặc “Tạo hội thoại mua đồ cơ bản”.'],
      fallbackUsed: true,
      shouldLogGap: true,
      gapReason: `missing_dialogue_topic:${topic}`,
    })
  }

  return buildDialogueAnswer(templates[0], entities.requestedLineCount)
}
