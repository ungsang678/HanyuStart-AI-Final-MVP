export const PRACTICE_PROGRESS_WEIGHT = 60

export function getPracticeProgressPercent(answeredCount, totalPracticeQuestions) {
  const total = Math.max(Number(totalPracticeQuestions || 0), 1)
  return Math.min(PRACTICE_PROGRESS_WEIGHT, Math.round((Number(answeredCount || 0) / total) * PRACTICE_PROGRESS_WEIGHT))
}
