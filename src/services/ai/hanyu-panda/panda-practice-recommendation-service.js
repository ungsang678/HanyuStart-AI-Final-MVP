function progressPercent(row = {}) {
  return Number(row.completionPercent ?? row.progressPercent ?? 0) || 0
}

function normalizeLessonId(value) {
  return String(value || '').trim()
}

function lessonTitle(lesson = {}, fallbackId = '') {
  return lesson.titleVi || lesson.title || lesson.name || `Bài ${fallbackId}`
}

function unique(values = []) {
  return [...new Set(values.filter(Boolean))]
}

export function buildPracticeRecommendation({ progressRows = [], quizAttempts = [], lessons = [], mistakes = [] } = {}) {
  const lessonById = new Map(lessons.map((lesson) => [normalizeLessonId(lesson.id || lesson.lessonId), lesson]))
  const lowQuizLessons = quizAttempts
    .filter((attempt) => typeof attempt.score === 'number' && attempt.score < 70)
    .map((attempt) => normalizeLessonId(attempt.lessonId || attempt.lesson?.id))
  const incompleteLessons = progressRows
    .filter((row) => row.status !== 'completed' || progressPercent(row) < 100)
    .map((row) => normalizeLessonId(row.lessonId || row.lesson?.id))
  const mistakeLessons = mistakes.map((row) => normalizeLessonId(row.lessonId || row.lesson?.id))
  const targets = unique([...lowQuizLessons, ...mistakeLessons, ...incompleteLessons]).slice(0, 3)

  if (!targets.length) {
    return {
      source: 'approved_lesson_data',
      workerCalls: 0,
      reason: 'default_daily_review',
      items: [
        { goal: 'vocabulary', title: 'Ôn từ vựng đã học', reason: 'Giữ phản xạ nghĩa và pinyin mỗi ngày.' },
        { goal: 'pattern', title: 'Luyện mẫu câu cơ bản', reason: 'Củng cố cách đặt câu beginner.' },
        { goal: 'review', title: 'Làm một quiz ngắn', reason: 'Tự kiểm tra phần còn chưa chắc.' },
      ],
    }
  }

  return {
    source: 'approved_lesson_data',
    workerCalls: 0,
    reason: 'progress_or_quiz_weakness',
    items: targets.map((lessonId) => {
      const lesson = lessonById.get(lessonId)
      return {
        goal: 'review',
        lessonId,
        title: lessonTitle(lesson, lessonId),
        reason: 'Bài này chưa hoàn thành, có lỗi luyện tập hoặc điểm quiz còn thấp.',
      }
    }),
  }
}