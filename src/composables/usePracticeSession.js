import { computed, ref } from 'vue'

import { evaluateAnswer } from '../services/learning/answer-evaluator'

function defaultAnswer(question) {
  if (!question) return ''
  if (question.type === 'matching') return {}
  if (question.type === 'sentence_order' || question.type === 'sentence_ordering') return []
  return ''
}

export function usePracticeSession(questions) {
  const currentIndex = ref(0)
  const answers = ref({})
  const checkedQuestionIds = ref(new Set())
  const feedback = ref(null)

  const currentQuestion = computed(() => questions.value[currentIndex.value] || null)
  const selectedAnswer = computed(() => (
    currentQuestion.value
      ? answers.value[currentQuestion.value.id] ?? defaultAnswer(currentQuestion.value)
      : ''
  ))

  function reset() {
    currentIndex.value = 0
    answers.value = {}
    checkedQuestionIds.value = new Set()
    feedback.value = null
  }

  function setAnswer(question, value) {
    if (!question) return

    answers.value = {
      ...answers.value,
      [question.id]: value,
    }
    feedback.value = null
  }

  function hasChecked(questionId) {
    return checkedQuestionIds.value.has(questionId)
  }

  function markChecked(questionId) {
    checkedQuestionIds.value = new Set([...checkedQuestionIds.value, questionId])
  }

  function evaluateCurrentAnswer() {
    if (!currentQuestion.value) return null
    const result = evaluateAnswer(currentQuestion.value, selectedAnswer.value)

    feedback.value = {
      type: result.isCorrect ? 'success' : 'error',
      title: result.isCorrect ? 'Chính xác' : 'Cần ôn lại',
      message: result.explanationVi || 'Hãy xem lại phần nội dung bài học rồi thử lại.',
      result,
    }

    return result
  }

  function nextQuestion() {
    if (currentIndex.value < questions.value.length - 1) {
      currentIndex.value += 1
      feedback.value = null
    }
  }

  return {
    currentIndex,
    answers,
    feedback,
    currentQuestion,
    selectedAnswer,
    reset,
    setAnswer,
    hasChecked,
    markChecked,
    evaluateCurrentAnswer,
    nextQuestion,
  }
}
