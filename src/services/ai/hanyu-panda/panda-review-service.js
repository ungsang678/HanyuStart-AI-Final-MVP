import { createPandaAnswer } from './panda-answer-normalizer.js'
import { buildPracticeRecommendation } from './panda-practice-recommendation-service.js'

export function buildReviewPlan({ progressRows = [], quizAttempts = [], lessons = [], mistakes = [] } = {}) {
  return buildPracticeRecommendation({ progressRows, quizAttempts, lessons, mistakes }).items
}

export async function answerReviewSuggestion({ userId, context = {} } = {}) {
  const plan = buildReviewPlan({
    progressRows: context.progressRows || [],
    quizAttempts: context.quizAttempts || [],
    lessons: context.lessons || [],
    mistakes: context.mistakes || [],
  })

  return createPandaAnswer({
    ok: true,
    type: 'review',
    intent: 'review_suggestion',
    source: 'review',
    confidence: context.progressRows?.length || context.quizAttempts?.length ? 'high' : 'medium',
    title: 'Gợi ý ôn tập hôm nay',
    intro: userId ? 'Dựa trên dữ liệu học tập hiện có của bạn.' : 'Gợi ý ôn tập cơ bản cho người mới học.',
    answer: 'Bạn nên học ít nhưng đều: ôn từ vựng, đọc ví dụ, sau đó làm quiz ngắn.',
    cards: plan.map((item, index) => ({
      label: `Việc ${index + 1}`,
      value: `${item.title} - ${item.reason}`,
    })),
    tips: ['Mỗi phiên ôn tập nên kéo dài 10-15 phút để giữ đều thói quen học.'],
    data: { plan },
  })
}
