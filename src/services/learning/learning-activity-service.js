const TIME_ZONE = 'Asia/Ho_Chi_Minh'

function validDate(value) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function toLearningDateKey(value, timeZone = TIME_ZONE) {
  const date = validDate(value)
  if (!date) return ''
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return byType.year + '-' + byType.month + '-' + byType.day
}

export function buildWeeklyLearningActivity({ quizAttempts = [], practiceAttempts = [], now = new Date(), timeZone = TIME_ZONE } = {}) {
  const today = validDate(now) || new Date()
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today)
    day.setDate(today.getDate() - (6 - index))
    const key = toLearningDateKey(day, timeZone)
    return { key, day: new Intl.DateTimeFormat('vi-VN', { timeZone, weekday: 'short' }).format(day), count: 0 }
  })
  const byKey = Object.fromEntries(days.map((day) => [day.key, day]))
  for (const value of [...quizAttempts.map((item) => item.completedAt), ...practiceAttempts.map((item) => item.attemptedAt)]) {
    const key = toLearningDateKey(value, timeZone)
    if (byKey[key]) byKey[key].count += 1
  }
  return days
}
