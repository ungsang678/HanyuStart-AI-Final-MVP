function createProfileValidationError(message, code) {
  const error = new Error(message)
  error.code = code
  return error
}

export function normalizePreferredDailyStudyTime(value) {
  if (value === null || value === undefined || value === '') return null

  const parsed = Number(value)
  if (!Number.isInteger(parsed)) {
    throw createProfileValidationError(
      'Thời lượng học mỗi ngày phải là số phút nguyên.',
      'invalid_preferred_daily_study_time',
    )
  }
  if (parsed < 5 || parsed > 480) {
    throw createProfileValidationError(
      'Thời lượng học mỗi ngày phải nằm trong khoảng 5-480 phút.',
      'invalid_preferred_daily_study_time',
    )
  }

  return parsed
}
