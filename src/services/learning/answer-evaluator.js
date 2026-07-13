function normalizeScalarAnswer(value) {
  if (value == null) return ''
  return String(value).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizeAnswer(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeScalarAnswer(item))
  }

  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[normalizeScalarAnswer(key)] = normalizeScalarAnswer(value[key])
        return result
      }, {})
  }

  return normalizeScalarAnswer(value)
}

function normalizedAnswersMatch(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false
    if (left.length !== right.length) return false
    return left.every((item, index) => item === right[index])
  }

  if (
    left &&
    right &&
    typeof left === 'object' &&
    typeof right === 'object'
  ) {
    const leftKeys = Object.keys(left)
    const rightKeys = Object.keys(right)

    if (leftKeys.length !== rightKeys.length) return false
    return leftKeys.every((key) => rightKeys.includes(key) && left[key] === right[key])
  }

  return left === right
}

export function formatAnswerForDisplay(value) {
  if (Array.isArray(value)) return value.join(' / ')
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .map(([key, nestedValue]) => `${key}: ${nestedValue}`)
      .join(', ')
  }

  return value == null || value === '' ? 'Chưa trả lời' : String(value)
}

export function evaluateAnswer(question, selectedAnswer) {
  const isCorrect = normalizedAnswersMatch(
    normalizeAnswer(selectedAnswer),
    normalizeAnswer(question?.correctAnswer),
  )

  return {
    questionId: question.id,
    questionType: question.type,
    skillType: question.skillType || null,
    promptVi: question.promptVi || '',
    promptHanzi: question.promptHanzi || '',
    promptPinyin: question.promptPinyin || '',
    promptDisplayText: question.promptDisplayText || question.promptHanzi || '',
    selectedAnswer,
    selectedAnswerText: formatAnswerForDisplay(selectedAnswer),
    correctAnswer: question.correctAnswer,
    correctAnswerText: formatAnswerForDisplay(question.correctAnswer),
    isCorrect,
    explanationVi: question.explanationVi || '',
  }
}

export function evaluateQuestionSet(questions, answersByQuestionId) {
  const answers = questions.map((question) => evaluateAnswer(
    question,
    answersByQuestionId?.[question.id],
  ))
  const totalQuestions = answers.length
  const correctCount = answers.filter((answer) => answer.isCorrect).length
  const incorrectCount = totalQuestions - correctCount
  const score = totalQuestions ? Math.round((correctCount / totalQuestions) * 100) : 0

  return {
    score,
    correctCount,
    incorrectCount,
    totalQuestions,
    answers,
  }
}
